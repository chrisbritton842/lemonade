"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { CoopRole, TaskStatus } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { prisma } from "@/lib/prisma";
import {
    commandCenterPagePath,
    homePagePath,
} from "@/paths";
import {
    completeTaskAndAwardPoints,
    TaskReviewError,
} from "../lib/complete-task-and-award-points";
import type {
    ReviewTaskState,
    TaskReviewDecision,
} from "../types";

const MAX_TRANSACTION_ATTEMPTS = 3;

const reviewTaskSchema = z
  .object({
    coopId: z.string().min(1).max(128),
    taskId: z.string().min(1).max(128),
    submittedAt: z.string().datetime({ offset: true }),
    decision: z.enum(["APPROVE", "REQUEST_CHANGES"]),
    feedback: z
        .string()
        .trim()
        .max(500, "Keep feedback to 500 characters or fewer."),
    })
    .superRefine((input, context) => {
        if (
            input.decision === "REQUEST_CHANGES" &&
            input.feedback.length === 0
        ) {
            context.addIssue({
                code: "custom",
                path: ["feedback"],
                message: "Explain what the worker needs to improve.",
            });
        }
    });

const isTransactionConflict = (error: unknown): boolean => {
    return (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
    );
}

const refreshReviewPages = (
    coopId: string,
    includeHome = false,
): void => {
    const paths = [commandCenterPagePath(coopId)];

    if (includeHome) {
        paths.push(homePagePath());
    }

    for (const path of paths) {
        try {
            revalidatePath(path);
        } catch (error) {
            console.error(
                "[reviewTaskAction] Could not refresh a review page.",
                {
                    path,
                    error,
                },
            );
        }
    }
}

const reviewTaskAction = async (
    _prevState: ReviewTaskState,
    formData: FormData,
): Promise<ReviewTaskState> => {
    const rawDecision = formData.get("decision");

    const decision: TaskReviewDecision | null =
        rawDecision === "APPROVE" ||
        rawDecision === "REQUEST_CHANGES"
            ? rawDecision
            : null;

        const parsed = reviewTaskSchema.safeParse({
            coopId: formData.get("coopId"),
            taskId: formData.get("taskId"),
            submittedAt: formData.get("submittedAt"),
            decision: rawDecision,
            feedback: formData.get("feedback") ?? "",
        });

        if (!parsed.success) {
            const feedbackErrors = parsed.error.issues
                .filter((issue) => issue.path[0] === "feedback")
                .map((issue) => issue.message);

            return {
                status: "error",
                decision,
                message:
                    feedbackErrors.length > 0
                        ? "Check the review feedback and try again."
                        : "The review request is invalid. Refresh the page and try again.",
                errors:
                    feedbackErrors.length > 0
                        ? { feedback: feedbackErrors }
                        : {},
                refreshQueue: false,
            };
        }

        const input = parsed.data;
        const expectedSubmittedAt = new Date(input.submittedAt);

        try {
            const currentUser = await getCurrentUser();
            const reviewerId = currentUser?.user.id;

            if (!reviewerId) {
                return {
                    status: "error",
                    decision: input.decision,
                    message: "Please sign in again before reviewing tasks.",
                    errors: {},
                    refreshQueue: false,
                };
            }

            for (
                let attempt = 1;
                attempt <= MAX_TRANSACTION_ATTEMPTS;
                attempt += 1
            ) {
                try {
                    await prisma.$transaction(
                        async (tx) => {
                            const reviewerMembership = 
                              await tx.membership.findFirst({
                                where: {
                                    userId: reviewerId,
                                    coopId: input.coopId,
                                    leftAt: null,
                                    roles: {
                                        some: {
                                            role: CoopRole.BOARD_OF_DIRECTORS,
                                        },
                                    },
                                },
                                select: {
                                    id: true,
                                },
                            });
                        
                        if (!reviewerMembership) {
                            throw new TaskReviewError(
                                "You must be an active board member of this business to review tasks.",
                                true,
                            );
                        }

                        const task = await tx.task.findFirst({
                            where: {
                                id: input.taskId,
                                coopId: input.coopId,
                            },
                            select: {
                                id: true,
                                coopId: true,
                                status: true,
                                assignedToId: true,
                                role: true,
                                points: true,
                                submittedAt: true,
                            },
                        });

                        if (
                            !task ||
                            task.status !== TaskStatus.NEEDS_REVIEW
                        ) {
                            throw new TaskReviewError(
                                "The task is no longer available for review. Please refresh and try again.",
                                true,
                            );
                        }

                        if (!task.assignedToId || !task.submittedAt) {
                            throw new TaskReviewError(
                                "The task is not assigned to a worker or has not been submitted. Please refresh and try again.",
                                true,
                            );
                        }

                        if (task.assignedToId === reviewerId) {
                            throw new TaskReviewError(
                                "Another board member must review your submission.",
                                true,
                            );
                        }

                        if (
                            task.submittedAt.getTime() !==
                            expectedSubmittedAt.getTime()
                        ) {
                            throw new TaskReviewError(
                                "This task has a newer submission. Review the latest version before deciding.",
                                true,
                            );
                        }

                        if (input.decision === "APPROVE") {
                            await completeTaskAndAwardPoints(tx, {
                                taskId: task.id,
                                coopId: task.coopId,
                            });

                            return;
                        }

                        const workerMembership =
                            await tx.membership.findFirst({
                                where: {
                                    userId: task.assignedToId,
                                    coopId: task.coopId,
                                    leftAt: null,
                                },
                                select: {
                                    id: true,
                                },
                            });

                        if (!workerMembership) {
                            throw new TaskReviewError(
                                "The assigned user must be an active member of this business.",
                                true,
                            );
                        }

                        const returned = await tx.task.updateMany({
                            where: {
                                id: task.id,
                                coopId: task.coopId,
                                status: TaskStatus.NEEDS_REVIEW,
                                assignedToId: task.assignedToId,
                                role: task.role,
                                points: task.points,
                                submittedAt: task.submittedAt,
                            },
                            data: {
                                status: TaskStatus.ASSIGNED,
                                reviewFeedback: input.feedback,
                                submittedAt: null,
                                verifiedAt: null,
                            },
                        });

                        if (returned.count !== 1) {
                            throw new TaskReviewError(
                                "This submission changed while you were reviewing it. Review the latest version.",
                                true,
                            );
                        }
                    },
                    {
                        isolationLevel:
                            Prisma.TransactionIsolationLevel.Serializable,
                    },
                );

                break;
            } catch (error) {
                if (isTransactionConflict(error)) {
                    if (attempt < MAX_TRANSACTION_ATTEMPTS) {
                        continue;
                    }

                    throw new TaskReviewError(
                        "Another update interrupted this review. Refresh the page and try again.",
                        true,
                    );
                }

                throw error;
            }
        }
    } catch (error) {
        if (error instanceof TaskReviewError) {
            if (error.refreshQueue) {
                refreshReviewPages(input.coopId);
            }

            return {
                status: "error",
                decision: input.decision,
                message: error.message,
                errors: {},
                refreshQueue: error.refreshQueue,
            };
        }

        console.error(
            "[reviewTaskAction] Could not save the task review.",
            {
                taskId: input.taskId,
                coopId: input.coopId,
                decision: input.decision,
                error,
            },
        );

        return {
            status: "error",
            decision: input.decision,
            message: "The review could not be saved. Please try again.",
            errors: {},
            refreshQueue: false,
        };
    }

    refreshReviewPages(
        input.coopId,
        input.decision === "APPROVE",
    );

    return {
        status: "success",
        decision: input.decision,
        message:
            input.decision === "APPROVE"
                ? "The task has been approved and points have been awarded."
                : "The task has been returned to the worker for changes.",
        errors: {},
        refreshQueue: false,
    };
}

export { reviewTaskAction };