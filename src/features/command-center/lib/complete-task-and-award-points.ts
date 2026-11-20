import type { Prisma } from "@/generated/prisma/client";
import {
    CoopRole,
    TaskStatus,
} from "@/generated/prisma/enums";

type CompleteTaskAndAwardPointsInput = {
    taskId: string;
    coopId: string;
};

const completeTaskAndAwardPoints = async (
    tx: Prisma.TransactionClient,
    { taskId, coopId }: CompleteTaskAndAwardPointsInput
) => {
    const task = await tx.task.findFirst({
        where: {
            id: taskId,
            coopId,
        },
        select: {
            id: true,
            assignedToId: true,
            role: true,
            points: true,
            status: true,
        },
    });

    if (!task) {
        throw new Error("Task not found");
    }

    const existingAward = await tx.taskPointAward.findUnique({
        where: {
            sourceTaskId: task.id,
        },
    });

    if (existingAward) {
        if (task.status !== TaskStatus.COMPLETE) {
            throw new Error("This task already has a points award and needs to be reviewed.");
        }

        return existingAward;
    }

    if (task.status !== TaskStatus.NEEDS_REVIEW) {
        throw new Error("Only tasks awaiting review can be verified.");
    }

    if (!task.assignedToId) {
        throw new Error("The task must be assigned to a member.");
    }

    if (!Number.isInteger(task.points) || task.points < 1) {
        throw new Error("The task must have a positive whole-number point value.");
    }

    const workerUserId = task.assignedToId;

    const membership= await tx.membership.findUnique({
        where: {
            userId_coopId: {
                userId: workerUserId,
                coopId,
            },
        },
        select: {
            id: true,
            leftAt: true,
        },
    });

    if (!membership || membership.leftAt !== null) {
        throw new Error(
            "The assigned user must be an active member of this business."
        );
    }

    const verifiedAt = new Date();

    const updatedTask = await tx.task.updateMany({
        where: {
            id: task.id,
            coopId,
            status: TaskStatus.NEEDS_REVIEW,
            assignedToId: workerUserId,
            role: task.role,
            points: task.points,
        },
        data: {
            status: TaskStatus.COMPLETE,
            verifiedAt,
        },
    });

    if (updatedTask.count !== 1) {
        throw new Error(
            "The task changed while it was being verified. Please refresh and try again."
        );
    }

    const award = await tx.taskPointAward.create({
        data: {
            sourceTaskId: task.id,
            membershipId: membership.id,
            role: task.role ?? CoopRole.MEMBER,
            points: task.points,
            awardedAt: verifiedAt,
        },
    });

    const updatedMembership = await tx.membership.updateMany({
        where: {
            id: membership.id,
            userId: workerUserId,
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
        throw new Error(
            "The membership changed while points were being awarded."
        );
    }

    return award;
};

export { completeTaskAndAwardPoints };