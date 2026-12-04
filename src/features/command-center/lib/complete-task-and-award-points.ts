import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import {
    CoopRole,
    TaskStatus,
} from "@/generated/prisma/enums";

class TaskReviewError extends Error {
    readonly refreshQueue: boolean;

    constructor(message: string, refreshQueue = false) {
        super(message);
        this.name = "TaskReviewError";
        this.refreshQueue = refreshQueue;
    }
}

type CompleteTaskInput = {
    taskId: string;
    coopId: string;
};

const completeTaskAndAwardPoints = async (
    tx: Prisma.TransactionClient,
    { taskId, coopId }: CompleteTaskInput,
) => {
    const task = await tx.task.findFirst({
        where: {
            id: taskId,
            coopId,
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

    if (!task || task.status !== TaskStatus.NEEDS_REVIEW) {
        throw new TaskReviewError(
            "This task is no longer awaiting review. Refresh the review queue.",
            true,
        );
    }

    if (!task.assignedToId || !task.submittedAt) {
        throw new TaskReviewError(
            "This submission is missing its worker or submission time. Ask the worker to resubmit it.",
            true,
        );
    }

    const existingAward = await tx.taskPointAward.findUnique({
        where: {
            sourceTaskId: task.id,
        },
        select: {
            id: true,
        },
    });

    if (existingAward) {
        throw new TaskReviewError(
            "Points have already been awarded for this task. It cannot be approved again.",
            true,
        );
    }

    if (!Number.isInteger(task.points) || task.points <= 0 || task.points > 2_147_483_647) {
        throw new TaskReviewError(
            "Set a positive whole-number point value before approving this task.",
        );
    }

    const membership = await tx.membership.findFirst({
        where: {
            userId: task.assignedToId,
            coopId,
            leftAt: null,
        },
        select: {
            id: true,
        },
    });

    if (!membership) {
        throw new TaskReviewError(
            "The assigned user must be an active member of this business.",
            true,
        );
    }

    const awardedAt = new Date();

    const completed = await tx.task.updateMany({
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
            status: TaskStatus.COMPLETE,
            verifiedAt: awardedAt,
            reviewFeedback: null,
        },
    });

    if (completed.count !== 1) {
        throw new TaskReviewError(
            "The task changed while it was being verified. Please refresh and try again.",
            true,
        );
    }

    const award = await tx.taskPointAward.create({
        data: {
            sourceTaskId: task.id,
            membershipId: membership.id,
            role: task.role ?? CoopRole.MEMBER,
            points: task.points,
            awardedAt,
        },
    });

    const updatedMembership = await tx.membership.updateMany({
        where: {
            id: membership.id,
            userId: task.assignedToId,
            coopId,
            leftAt: null,
        },
        data: {
            pointsAccrued: {
                increment: task.points,
            },
        },
    });

    if (updatedMembership.count !== 1) {
        throw new TaskReviewError(
            "The membership changed while points were being awarded.",
            true,
        );
    }

    return award;
};

export { completeTaskAndAwardPoints, TaskReviewError };