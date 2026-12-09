"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { TaskStatus } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { prisma } from "@/lib/prisma";
import { commandCenterPagePath,signInPagePath } from "@/paths";

const submitTaskForReviewSchema = z.object({
    taskId: z.string().trim().min(1).max(128),
    coopId: z.string().trim().min(1).max(128),
});

const submitTaskForReviewAction = async (formData: FormData): Promise<void> => {
    const user = await getCurrentUser();

    if (!user) {
        redirect(signInPagePath());
    }

    const parsed = submitTaskForReviewSchema.safeParse({
        taskId: formData.get("taskId"),
        coopId: formData.get("coopId"),
    });

    if (!parsed.success) {
        throw new Error("Missing or invalid task information.");
    }

    const { taskId, coopId } = parsed.data;

    const submitted = await prisma.task.updateMany({
        where: {
            id: taskId,
            coopId,
            assignedToId: user.user.id,
            status: TaskStatus.ASSIGNED,
            cooperative: {
                memberships: {
                    some: {
                        userId: user.user.id,
                        leftAt: null,
                    },
                },
            },
        },
        data: {
            status: TaskStatus.NEEDS_REVIEW,
            submittedAt: new Date(),
            verifiedAt: null,
        },
    });

    if (submitted.count !== 1) {
        throw new Error(
            "This task could not be submitted. It may no longer be assigned to you, may already be awaiting review, or you may no longer be an active member of this business.",
        );
    }

    revalidatePath(commandCenterPagePath(coopId));
};

export { submitTaskForReviewAction };