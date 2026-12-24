export const access = {
    "view": [
        "expiries",
        "startv2",
        "history",
        "historyv2",
        "speed",
        "exit",
        "stream",
        "option_chain",
        "subscribev2",
        "unsubscribev2"
    ],
    "trade": [
        "order",
        "cancelorder",
        "orderbook",
        "positions",
        "updateorder"
    ],
    "admin": [
        "authenticate",
        "scrips",
        "subscribe",
        "unsubscribe"
    ]
} as const;
