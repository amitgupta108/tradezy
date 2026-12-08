const marketTimings = {
    'nse_fo': [[9, 15], [15, 30]],
    'nse_cm': [[9, 15], [15, 30]],
    'mcx_fo': [[9, 0], [23, 50]],
}

function isMarketOpen(exchange: string): boolean {
    const now = new Date();
    const day = now.getDay();
    const time = now.getHours() * 60 + now.getMinutes();

    const isHoliday = day === 0 || day === 6;
    const marketTimes = marketTimings[exchange];

    if (isHoliday || !marketTimes) return false;
    return marketTimes.some(range => {
        const [start, end] = range;
        const startTime = start[0] * 60 + start[1];
        const endTime = end[0] * 60 + end[1];
        return time >= startTime && time < endTime;
    });
}

console.log(isMarketOpen('nse_fo'));