import { CoopRole, TaskStatus } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { prisma } from "@/lib/prisma";
import type {
    CommandCenterReviewTask,
} from "../types";

const getTasksToReview = async (
    coopId: string,
    timeZone = "America/Los_Angeles",
): Promise<CommandCenterReviewTask[]> => {
    const currentUser = await getCurrentUser();

    if (!currentUser) {
        return [];
    }

    const reviewerId = currentUser.user.id;

    const boardMembership = await prisma.membership.findFirst({
        where: {
            userId: reviewerId,
            coopId,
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

    if (!boardMembership) {
        return [];
    }

    const tasks = await prisma.task.findMany({
        where: {
            coopId,
            status: TaskStatus.NEEDS_REVIEW,
            cooperative: {
                memberships: {
                    some: {
                        userId: reviewerId,
                        leftAt: null,
                        roles: {
                            some: {
                                role: CoopRole.BOARD_OF_DIRECTORS,
                            },
                        },
                    },
                },
            },
        },
        orderBy: [
            {
                submittedAt: {
                    sort: "asc",
                    nulls: "last",
                },
            },
            {
                id: "asc",
            },
        ],
        select: {
            id: true,
            title: true,
            description: true,
            role: true,
            points: true,
            assignedToId: true,
            submittedAt: true,
            reviewFeedback: true,
            assignedTo: {
                select: {
                    displayName: true,
                    username: true,
                    memberships: {
                        where: {
                            coopId,
                            leftAt: null,
                        },
                        select: {
                            id: true,
                        },
                        take: 1,
                    },
                },
            },
        },
    });

    const dateFormatter = new Intl.DateTimeFormat("en-US", {
        timeZone,
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZoneName: "short",
    });

    return tasks.map((task): CommandCenterReviewTask => {
        let unavailableReason: string | null = null;

        if (!task.assignedTo || !task.assignedTo) {
            unavailableReason = "This task needs an assigned member before review.";
        } else if (task.assignedToId === reviewerId) {
            unavailableReason = 
              "Another board member must review your work.";
        } else if (task.assignedTo.memberships.length === 0) {
            unavailableReason =
              "The assigned member is no longer active in this business.";
        } else if (!task.submittedAt) {
            unavailableReason =
              "This task needs to be submitted again to record its submission time.";
        }

        return {
            id: task.id,
            title: task.title,
            description: task.description,
            role: task.role,
            points: task.points,
            assignedToName:
              task.assignedTo?.displayName?.trim() ||
              task.assignedTo?.username ||
              (task.assignedTo ? "A member" : "Unassigned"),
            submittedAtISO:
              task.submittedAt?.toISOString() ?? null,
            submittedAtLabel: task.submittedAt
              ? dateFormatter.format(task.submittedAt)
              : "Submission time unavailable",
            reviewFeedback: task.reviewFeedback,
            canReview: unavailableReason === null,
            unavailableReason,
        };
    });
};

export { getTasksToReview };