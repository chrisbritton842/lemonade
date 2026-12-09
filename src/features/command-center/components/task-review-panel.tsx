"use client";

import {
    Badge,
    Box,
    Button,
    Card,
    Field,
    Flex,
    Heading,
    Stack,
    Text,
    Textarea,
} from "@chakra-ui/react";
import {
    startTransition,
    useActionState,
    useCallback,
    useEffect,
    useId,
    useRef,
    useState,
} from "react";
import { reviewTaskAction } from "@/features/command-center/actions/review-task";
import type {
    CommandCenterReviewTask,
    ReviewTaskState,
    TaskReviewDecision,
} from "@/features/command-center/types";
import type { CoopRole } from "@/generated/prisma/enums";

const ROLE_LABELS: Record<CoopRole, string> = {
    MEMBER: "General",
    BOARD_OF_DIRECTORS: "Board of Directors",
    PRODUCTION: "Production",
    CUSTOMER_SERVICE: "Customer Service",
    INVENTORY: "Inventory",
    MARKETING: "Marketing",
    ACCOUNTING: "Accounting",
};

const INITIAL_STATE: ReviewTaskState = {
    status: "idle",
    decision: null,
    message: "",
    errors: {},
};

type ReviewNotice = Pick<
  ReviewTaskState,
  "status" | "message"
> & {
    submissionKey: string;
};

type TaskReviewPanelProps = {
    coopId: string;
    tasks: CommandCenterReviewTask[];
};

const TaskReviewPanel = ({
    coopId,
    tasks,
}: TaskReviewPanelProps) => {
    const [notice, setNotice] = useState<ReviewNotice | null>(null,);

    const [completedSubmissions, setCompletedSubmissions] = useState<Set<string>>(() => new Set());

    const onNotice = useCallback((nextNotice: ReviewNotice) => {
        setNotice(nextNotice);

        if (nextNotice.status === "success") {
            setCompletedSubmissions((current) =>
              new Set(current).add(nextNotice.submissionKey),
            );
        }
    }, []);

    const visibleTasks = tasks.filter(
        (task) =>
            !completedSubmissions.has(
                `${task.id}: ${task.submittedAtISO ?? "missing"}`,
            ),
    );

    return (
        <Card.Root
          bg="app.surface"
          borderColor="app.border"
          borderRadius="xl"
        >
            <Card.Header>
                <Flex
                  align="center"
                  justify="space-between"
                  gap={3}
                  wrap="wrap"
                >
                    <Heading as="h2" size="md" color="app.text">
                        Tasks to Review
                    </Heading>

                    <Badge colorPalette="brand" variant="subtle">
                        {visibleTasks.length} awaiting review
                    </Badge>
                </Flex>

                <Text color="app.mutedText" fontSize="sm">
                    Check completed work and award points.
                </Text>
            </Card.Header>

            <Card.Body pt={0}>
                <Box
                  role="status"
                  aria-live="polite"
                  aria-atomic="true"
                >
                    {notice?.status === "success" && (
                        <Text mb={4} color="brand.fg">
                            {notice.message}
                        </Text>
                    )}
                </Box>

                <Box role="alert" aria-atomic="true">
                    {notice?.status === "error" && (
                        <Text mb={4} color="red.600">
                            {notice.message}
                        </Text>
                    )}
                </Box>

                {visibleTasks.length === 0 ? (
                    <Text color="app.mutedText">
                        No tasks need review right now.
                    </Text>
                ) : (
                    <Stack gap={4}>
                        {visibleTasks.map((task) => (
                            <ReviewTaskCard
                              key={`${task.id}: ${task.submittedAtISO ?? "missing"}`}
                              coopId={coopId}
                              task={task}
                              onNotice={onNotice}
                            />
                        ))}
                    </Stack>
                )}
            </Card.Body>
        </Card.Root>
    );
}

type ReviewTaskCardProps = {
    coopId: string;
    task: CommandCenterReviewTask;
    onNotice: (notice: ReviewNotice) => void;
};

const ReviewTaskCard = ({
    coopId,
    task,
    onNotice,
}: ReviewTaskCardProps) => {
    const id = useId();

    const [decision, setDecision] =
      useState<TaskReviewDecision>("APPROVE");

    const [feedback, setFeedback] = useState("");

    const feedbackRef = useRef<HTMLTextAreaElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const restoreToggleFocus = useRef(false);

    const isRequestingChanges =
      decision === "REQUEST_CHANGES";

    const [state, formAction, pending] = useActionState<
      ReviewTaskState,
      FormData
    >(
        async (
            previousState,
            formData,
        ): Promise<ReviewTaskState> => {
            try {
                const result = await reviewTaskAction(
                    previousState,
                    formData,
                );

                if (
                    result.status === "success" ||
                    result.refreshQueue
                ) {
                    startTransition(() => {
                        onNotice({
                            status: result.status,
                            message: `${task.title}: ${result.message}`,
                            submissionKey:
                                `${task.id}:${task.submittedAtISO ?? "missing"}`,
                        });
                    });
                }

                return result;
            } catch {
                return {
                    status: "error",
                    decision:
                        formData.get("decision") === "REQUEST_CHANGES"
                            ? "REQUEST_CHANGES"
                            : "APPROVE",
                    message:
                        "The review could not be confirmed.Please try again.",
                    errors: {},
                };
            }
        },
        INITIAL_STATE,
    );

    useEffect(() => {
        if (isRequestingChanges) {
            feedbackRef.current?.focus();
        } else if (restoreToggleFocus.current) {
            toggleRef.current?.focus();
            restoreToggleFocus.current = false;
        }
    }, [isRequestingChanges]);

    const showError = 
        !pending &&
        state.status === "error" &&
        (
            state.decision === null ||
            state.decision === decision
        );

    const feedbackError =
        showError && isRequestingChanges
            ? state.errors.feedback?.join(" ")
            : undefined;

    const canReview =
        task.canReview && Boolean(task.submittedAtISO);

    const unavailableReason =
        task.unavailableReason?.trim() ||
        (
            !task.submittedAtISO
                ? "Review is unavailable because the submission time is missing."
                : "You cannot review this submission."
        );

    return (
        <Box
            as="article"
            aria-labelledby={`${id}-title`}
            bg="app.subtleSurface"
            p={{ base: 4, md: 5 }}
            borderWidth="1px"
            borderColor="app.border"
            borderRadius="lg"
        >
            <Stack gap={3}>
                <Heading
                    as="h3"
                    size="sm"
                    id={`${id}-title`}
                    color="app.text"
                    overflowWrap="anywhere"
                >
                    {task.title}
                </Heading>

                <Flex gap={2} align="center" wrap="wrap">
                    <Badge colorPalette="brand">
                        {ROLE_LABELS[task.role ?? "MEMBER"]}
                    </Badge>

                    <Text fontSize="sm" color="app.mutedText">
                        {task.points}{" "}
                        {task.points === 1 ? "point" : "points"}
                    </Text>
                </Flex>

                {task.description && (
                    <Text
                        color="app.text"
                        fontSize="sm"
                        whiteSpace="pre-wrap"
                        overflowWrap="anywhere"
                    >
                        {task.description}
                    </Text>
                )}

                <Box
                    color="app.mutedText"
                    fontSize="sm"
                    overflowWrap="anywhere"
                >
                    <Text>Assigned to {task.assignedToName}</Text>

                    <Text>
                        Submitted{" "}
                        {task.submittedAtISO ? (
                            <time dateTime={task.submittedAtISO}>
                                {task.submittedAtLabel}
                            </time>
                        ) : (
                            task.submittedAtLabel
                        )}
                    </Text>
                </Box>

                {task.reviewFeedback && (
                    <Box
                        bg="app.surface"
                        borderRadius="md"
                        p={3}
                    >
                        <Text
                            fontSize="sm"
                            fontWeight="semibold"
                            color="app.text"
                        >
                            Previous review feedback
                        </Text>
                        
                        <Text
                            fontSize="sm"
                            color="app.text"
                            whiteSpace="pre-wrap"
                            overflowWrap="anywhere"
                        >
                            {task.reviewFeedback}
                        </Text>
                    </Box>
                )}

                {!canReview ? (
                    <Text color="app.mutedText" fontSize="sm">
                        {unavailableReason}
                    </Text>
                ) : (
                    <form
                        action={formAction}
                        aria-label={`Review ${task.title}`}
                        aria-busy={pending}
                    >
                        <input
                            type="hidden"
                            name="coopId"
                            value={coopId}
                        />

                        <input
                            type="hidden"
                            name="taskId"
                            value={task.id}
                        />

                        <input
                            type="hidden"
                            name="submittedAt"
                            value={task.submittedAtISO ?? ""}
                        />

                        <input
                            type="hidden"
                            name="decision"
                            value={decision}
                        />

                        <Box
                            id={`${id}-feedback-region`}
                            hidden={!isRequestingChanges}
                        >
                            {isRequestingChanges && (
                                <Field.Root
                                    required
                                    invalid={Boolean(feedbackError)}
                                    disabled={pending}
                                >
                                    <Field.Label htmlFor={`${id}-feedback`}>
                                        What needs to change?{" "}
                                        <Field.RequiredIndicator />
                                    </Field.Label>

                                    <Textarea
                                        id={`${id}-feedback`}
                                        ref={feedbackRef}
                                        name="feedback"
                                        value={feedback}
                                        onChange={(event) => 
                                            setFeedback(event.target.value)
                                        }
                                        required
                                        disabled={pending}
                                        rows={3}
                                        maxLength={500}
                                        color="app.text"
                                        bg="app.surface"
                                        borderColor="app.border"
                                        focusRingColor="brand.focusRing"
                                        aria-invalid={Boolean(feedbackError)}
                                        aria-describedby={
                                            feedbackError
                                                ? `${id}-feedback-error`
                                                : undefined
                                        }
                                    />

                                    {feedbackError && (
                                        <Field.ErrorText
                                            id={`${id}-feedback-error`}
                                        >
                                            {feedbackError}
                                        </Field.ErrorText>
                                    )}
                                </Field.Root>
                            )}
                        </Box>

                        <Flex
                            gap={2}
                            wrap="wrap"
                            mt={isRequestingChanges ? 3 : 0}
                        >
                            <Button
                                type="submit"
                                size="sm"
                                colorPalette="brand"
                                loading={pending}
                                disabled={pending}
                                loadingText={
                                    isRequestingChanges
                                        ? "Sending..."
                                        : "Approving..."
                                }
                            >
                                {isRequestingChanges
                                    ? "Send Feedback"
                                    : "Approve Completion"
                                }
                            </Button>

                            <Button
                                ref={toggleRef}
                                type="button"
                                size="sm"
                                variant="outline"
                                colorPalette="brand"
                                disabled={pending}
                                aria-expanded={isRequestingChanges}
                                aria-controls={`${id}-feedback-region`}
                                onClick={() => {
                                    restoreToggleFocus.current = 
                                        isRequestingChanges;

                                    setDecision(
                                        isRequestingChanges
                                            ? "APPROVE"
                                            : "REQUEST_CHANGES",
                                    );
                                }}
                            >
                                {isRequestingChanges
                                    ? "Cancel"
                                    : "Needs More Work"
                                }
                            </Button>
                        </Flex>

                        <Box role="alert" aria-atomic="true">
                            {showError && !state.refreshQueue && (
                                <Text
                                    mt={3}
                                    color="red.600"
                                    fontSize="sm"
                                >
                                    {state.message}
                                </Text>
                            )}
                        </Box>
                    </form>
                )}
            </Stack>
        </Box>
    );
}

export { TaskReviewPanel };