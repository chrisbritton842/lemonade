import {
    Badge,
    Button,
    Card,
    Heading,
    HStack,
    Stack,
    Text,
} from "@chakra-ui/react";
import { submitTaskForReviewAction } from "@/features/command-center/actions/submit-task-for-review";
import type { CommandCenterTask } from "@/features/command-center/types";

type MyJobsPanelProps = {
    coopId: string;
    tasks: CommandCenterTask[];
};

const MyJobsPanel = ({ coopId, tasks }: MyJobsPanelProps) => {
    const activeTasks = tasks.filter((task) => task.status === "ASSIGNED");
    const reviewTasks = tasks.filter((task) => task.status === "NEEDS_REVIEW");

    const hasNoTasks = activeTasks.length === 0 && reviewTasks.length === 0;

    return (
        <Card.Root bg="app.surface" borderColor="app.border">
            <Card.Body>
                <Stack gap={5}>
                    <Stack gap={1}>
                        <Heading size="md" color="app.text">My Jobs</Heading>
                        <Text color="app.mutedText" fontSize="sm">
                            These are tasks that have been assigned to you.
                        </Text>
                    </Stack>

                    {hasNoTasks && (
                        <Text color="app.mutedText">
                            You do not have any jobs right now.
                        </Text>
                    )}

                    {activeTasks.length > 0 && (
                        <Stack gap={3}>
                            <Heading size="sm" color="app.text">
                                To Do
                            </Heading>

                            {activeTasks.map((task) => {
                                const hasReviewFeedback = Boolean(
                                    task.reviewFeedback?.trim(),
                                );

                                return (
                                    <Card.Root
                                        key={task.id}
                                        bg="app.subtleSurface"
                                        borderColor="app.border"
                                    >
                                        <Card.Body>
                                            <Stack gap={3}>
                                                <HStack
                                                    justify="space-between"
                                                    align="start"
                                                    gap={3}
                                                    wrap="wrap"
                                                >
                                                    <Stack gap={1} minW={0}>
                                                        <Text
                                                            fontWeight="semibold"
                                                            color="app.text"
                                                            overflowWrap="anywhere"
                                                        >
                                                            {task.title}
                                                        </Text>

                                                        {task.description && (
                                                            <Text
                                                                color="app.mutedText"
                                                                fontSize="sm"
                                                                whiteSpace="pre-wrap"
                                                                overflowWrap="anywhere"
                                                            >
                                                                {task.description}
                                                            </Text>
                                                        )}

                                                        {task.dueDateLabel && (
                                                            <Text
                                                                color="app.mutedText"
                                                                fontSize="xs"
                                                            >
                                                                Due: {task.dueDateLabel}
                                                            </Text>
                                                        )}
                                                    </Stack>

                                                    <Badge
                                                        colorPalette="brand"
                                                        variant="subtle"
                                                    >
                                                        {task.points} point
                                                        {task.points === 1 ? "" : "s"}
                                                    </Badge>
                                                </HStack>

                                                {hasReviewFeedback && (
                                                    <Stack
                                                        gap={2}
                                                        p={3}
                                                        bg="app.surface"
                                                        borderWidth="1px"
                                                        borderColor="app.border"
                                                        borderRadius="md"
                                                    >
                                                        <Text
                                                            fontWeight="semibold"
                                                            fontSize="sm"
                                                            color="app.text"
                                                        >
                                                            Changes requested
                                                        </Text>

                                                        <Text
                                                            color="app.mutedText"
                                                            fontSize="sm"
                                                            whiteSpace="pre-wrap"
                                                            overflowWrap="anywhere"
                                                        >
                                                            {task.reviewFeedback}
                                                        </Text>

                                                        <Text
                                                            color="app.mutedText"
                                                            fontSize="xs"
                                                        >
                                                            Make these changes, then submit your task again.
                                                        </Text>
                                                    </Stack>
                                                )}

                                                <form action={submitTaskForReviewAction}>
                                                    <input
                                                        type="hidden"
                                                        name="taskId"
                                                        value={task.id}
                                                    />

                                                    <input
                                                        type="hidden"
                                                        name="coopId"
                                                        value={coopId}
                                                    />

                                                    <Button
                                                        type="submit"
                                                        size="sm"
                                                        colorPalette="brand"
                                                    >
                                                        {hasReviewFeedback
                                                            ? "Submit Again"
                                                            : "I'm done!"}
                                                    </Button>
                                                </form>
                                            </Stack>
                                        </Card.Body>
                                    </Card.Root>
                                );
                            })}
                        </Stack>
                    )}

                    {reviewTasks.length > 0 && (
                        <Stack gap={3}>
                            <Stack gap={1}>
                                <Heading size="sm" color="app.text">
                                    Waiting for Check
                                </Heading>

                                <Text color="app.mutedText" fontSize="sm">
                                    A board member will check your work. Points are added after approval.
                                </Text>
                            </Stack>

                            {reviewTasks.map((task) => (
                                <Card.Root
                                    key={task.id}
                                    bg="app.subtleSurface"
                                    borderColor="app.border"
                                >
                                    <Card.Body>
                                        <HStack
                                            justify="space-between"
                                            align="start"
                                            gap={3}
                                            wrap="wrap"
                                        >
                                            <Stack gap={1} minW={0}>
                                                <Text
                                                    fontWeight="semibold"
                                                    color="app.text"
                                                    overflowWrap="anywhere"
                                                >
                                                    {task.title}
                                                </Text>

                                                {task.description && (
                                                    <Text
                                                        color="app.mutedText"
                                                        fontSize="sm"
                                                        whiteSpace="pre-wrap"
                                                        overflowWrap="anywhere"
                                                    >
                                                        {task.description}
                                                    </Text>
                                                )}
                                            </Stack>

                                            <Badge
                                                colorPalette="indigo"
                                                variant="subtle"
                                            >
                                                Needs Review
                                            </Badge>
                                        </HStack>
                                    </Card.Body>
                                </Card.Root>
                            ))}
                        </Stack>
                    )}
                </Stack>
            </Card.Body>
        </Card.Root>
    );
};

export { MyJobsPanel };
