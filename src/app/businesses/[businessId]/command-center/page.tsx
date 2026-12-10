import { redirect } from "next/navigation";
import { CommandCenterPageShell } from "@/features/command-center/components/command-center-page-shell";
import { getTasksToReview } from "@/features/command-center/queries/get-tasks-to-review";
import { CoopRole } from "@/generated/prisma/enums";
import { getCurrentUser } from "@/lib/auth/get-current-user";
import { prisma } from "@/lib/prisma";
import { homePagePath, signInPagePath } from "@/paths";

type CommandCenterPageProps = {
    params: Promise<{
        businessId: string;
    }>;
};

const APP_TIME_ZONE = "America/Los_Angeles";

const formatEventDate = (date: Date) => {
    return date.toLocaleString("en-US", {
        timeZone: APP_TIME_ZONE,
        weekday: "long",
        month: "long",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
    });
};

const formatDate = (date: Date | null) => {
    if (!date) return null;

    return date.toLocaleDateString("en-US", {
        timeZone: APP_TIME_ZONE,
        weekday: "short",
        month: "short",
        day: "numeric",
    });
};

const formatDateKey = (date: Date) => {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: APP_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);

    const valueByType = new Map(parts.map((part) => [part.type, part.value]));

    return `${valueByType.get("year")}-${valueByType.get(
        "month"
    )}-${valueByType.get("day")}`;
};

const formatDateLabel = (date: Date) => {
    return date.toLocaleDateString("en-US", {
        timeZone: APP_TIME_ZONE,
        weekday: "long",
        month: "long",
        day: "numeric",
    });
};

const formatTimeLabel = (startsAt: Date, endsAt: Date | null) => {
    const startLabel = startsAt.toLocaleTimeString("en-US", {
        timeZone: APP_TIME_ZONE,
        hour: "numeric",
        minute: "2-digit",
    });

    if (!endsAt) {
        return startLabel;
    }

    const endLabel = endsAt.toLocaleTimeString("en-US", {
        timeZone: APP_TIME_ZONE,
        hour: "numeric",
        minute: "2-digit",
    });

    return `${startLabel} - ${endLabel}`;
};

const formatDateInput = (date: Date) => {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone: APP_TIME_ZONE,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(date);
};

const formatTimeInput = (date: Date | null) => {
    if (!date) {
        return "";
    }

    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: APP_TIME_ZONE,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
    }).formatToParts(date);

    const valueByType = new Map(parts.map((part) => [part.type, part.value]));

    return `${valueByType.get("hour")}:${valueByType.get("minute")}`;
};

const CommandCenterPage = async ({ params }: CommandCenterPageProps) => {
    const { businessId } = await params;

    const currentUser = await getCurrentUser();

    if (!currentUser) {
        redirect(signInPagePath());
    }

    const now = new Date();

    const coop = await prisma.cooperative.findUnique({
        where: {
            id: businessId,
        },
        include: {
            memberships: {
                where: {
                    userId: currentUser.user.id,
                    leftAt: null,
                },
                include: {
                    roles: true,
                },
            },
            events: {
                where: {
                    startsAt: {
                        gte: now,
                    },
                    status: {
                        not: "CANCELLED",
                    },
                },
                orderBy: {
                    startsAt: "asc",
                },
                take: 10,
            },
            chatMessages: {
                where: {
                    status: "VISIBLE",
                },
                orderBy: {
                    createdAt: "desc",
                },
                take: 25,
                include: {
                    author: {
                        select: {
                            username: true,
                            displayName: true,
                        },
                    },
                },
            },
            products: {
                where: {
                    isActive: true,
                },
                orderBy: {
                    createdAt: "asc",
                },
            },
            rules: {
                where: {
                    isActive: true,
                },
                orderBy: {
                    createdAt: "asc",
                },
            },
        },
    });

    if (!coop) {
        redirect(homePagePath());
    }

    const membership = coop.memberships[0];

    if (!membership) {
        redirect(homePagePath());
    }

    const nextEvent = coop.events[0]
        ? {
              id: coop.events[0].id,
              title: coop.events[0].title,
              startsAtLabel: formatEventDate(coop.events[0].startsAt),
              location: coop.events[0].location,
              status: coop.events[0].status,
          }
        : null;

    const myTasks = await prisma.task.findMany({
        where: {
            coopId: coop.id,
            assignedToId: currentUser.user.id,
            status: {
                in: ["ASSIGNED", "NEEDS_REVIEW"],
            },
        },
        orderBy: [
            {
                dueDate: "asc",
            },
            {
                createdAt: "desc",
            },
        ],
    });

    const myTaskItems = myTasks.map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        role: task.role,
        points: task.points,
        status: task.status,
        dueDateLabel: formatDate(task.dueDate),
        reviewFeedback: task.reviewFeedback,
    }));

    const availableTasks = await prisma.task.findMany({
        where: {
            coopId: coop.id,
            status: "AVAILABLE",
        },
        orderBy: [
            {
                dueDate: "asc",
            },
            {
                createdAt: "desc",
            },
        ],
    });

    const availableTaskItems = availableTasks.map((task) => ({
        id: task.id,
        title: task.title,
        description: task.description,
        role: task.role,
        points: task.points,
        status: task.status,
        dueDateLabel: formatDate(task.dueDate),
    }));

    const proposals = await prisma.proposal.findMany({
        where: {
            coopId: coop.id,
        },
        include: {
            createdBy: true,
            votes: true,
        },
        orderBy: [
            {
                createdAt: "desc",
            },
        ],
    });

    const proposalItems = proposals.map((proposal) => {
        const yesVotes = proposal.votes.filter((vote) => vote.choice === "YES").length;
        const noVotes = proposal.votes.filter((vote) => vote.choice === "NO").length;
        const abstainVotes = proposal.votes.filter((vote) => vote.choice === "ABSTAIN").length;
        
        const currentUserVote = proposal.votes.find(
            (vote) => vote.userId === currentUser.user.id
        )?.choice ?? null;

        return {
            id: proposal.id,
            title: proposal.title,
            description: proposal.description,
            type: proposal.type,
            status: proposal.status,
            createdByName:
                proposal.createdBy?.displayName ??
                proposal.createdBy?.username ??
                "A member",
            createdAtLabel: proposal.createdAt.toLocaleDateString("en-US", {
                month: "short",
                day: "numeric",
            }),
            yesVotes,
            noVotes,
            abstainVotes,
            currentUserVote,
        };
    });

    const currentUserIsBoardMember = membership.roles.some(
        (membershipRole) => membershipRole.role === CoopRole.BOARD_OF_DIRECTORS
    );

    const tasksToReview = currentUserIsBoardMember
        ? await getTasksToReview(coop.id)
        : [];

    const calendarEvents = coop.events.map((event) => ({
        id: event.id,
        title: event.title,
        description: event.description,
        location: event.location,
        type: event.type,
        status: event.status,
        dateKey: formatDateKey(event.startsAt),
        dateLabel: formatDateLabel(event.startsAt),
        timeLabel: formatTimeLabel(event.startsAt, event.endsAt),
    }));

    const chatMessages = [...coop.chatMessages]
        .reverse()
        .map((message) => ({
            id: message.id,
            content: message.content,
            authorName:
                message.author.displayName ?? message.author.username ?? "A member",
            createdAtLabel: message.createdAt.toLocaleTimeString("en-US", {
                timeZone: "America/Los_Angeles",
                hour: "numeric",
                minute: "2-digit",
            }),
        }));

    const productItems = coop.products.map((product) => ({
        id: product.id,
        name: product.name,
        description: product.description,
        priceCents: product.priceCents,
        isActive: product.isActive,
    }));

    const ruleItems = coop.rules.map((rule) => ({
        id: rule.id,
        text: rule.text,
        isActive: rule.isActive,
    }));

    const editableEvents = coop.events.map((event) => ({
        id: event.id,
        title: event.title,
        description: event.description,
        location: event.location,
        type: event.type,
        date: formatDateInput(event.startsAt),
        startTime: formatTimeInput(event.startsAt),
        endTime: formatTimeInput(event.endsAt),
    }));

    return (
        <CommandCenterPageShell
            coop={{
                id: coop.id,
                name: coop.name,
                description: coop.description,
            }}
            membership={{
                roles: membership.roles.map((membershipRole) => ({
                    role: membershipRole.role,
                })),
            }}
            nextEvent={nextEvent}
            tasks={myTaskItems}
            availableTasks={availableTaskItems}
            proposals={proposalItems}
            events={calendarEvents}
            editableEvents={editableEvents}
            messages={chatMessages}
            products={productItems}
            rules={ruleItems}
            currentUserIsBoardMember={currentUserIsBoardMember}
            tasksToReview={tasksToReview}
        />
    );
};

export default CommandCenterPage;