function formatExpiry(expiry, type) {
    if (expiry) {
        var e = expiry.slice(0, 2).concat('-').concat(expiry.slice(2, 3)).concat(expiry.slice(3, 5).toLowerCase()).concat('-20').concat(expiry.slice(5));
        return type === 'datetime' ? (new Date((e).concat(', 05:30'))).toISOString() : e; // add 5.30 to 15:30 to get 21:00 UTC
    }
}

console.log(formatExpiry('01DEC26', 'datetime'))

console.log(new Date('01DEC26').toDateString());