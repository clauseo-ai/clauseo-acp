//! Times as the apps write them, read to Unix milliseconds, and written back for a document:
//! RFC 3339 text (`2025-03-04T10:02:03.123456Z`, `+05:30`) and Unix seconds with a fraction
//! (`ChatGPT`'s `create_time`). All in UTC: no time zone database here.

/// RFC 3339 / ISO 8601 date-time text to Unix milliseconds: `YYYY-MM-DDTHH:MM[:SS[.frac]]`
/// then `Z` or `±HH:MM` (a space for the `T`, and no zone read as UTC, are taken too).
pub fn parse_rfc3339(text: &str) -> Option<i64> {
    let b = text.trim().as_bytes();
    let num = |from: usize, len: usize| -> Option<i64> {
        let part = b.get(from..from + len)?;
        part.iter().try_fold(0i64, |acc, &d| {
            d.is_ascii_digit().then(|| acc * 10 + i64::from(d - b'0'))
        })
    };
    let year = num(0, 4)?;
    if b.get(4) != Some(&b'-') || b.get(7) != Some(&b'-') {
        return None;
    }
    let (month, day) = (num(5, 2)?, num(8, 2)?);
    if !matches!(b.get(10), Some(b'T' | b't' | b' ')) || b.get(13) != Some(&b':') {
        return None;
    }
    let (hour, minute) = (num(11, 2)?, num(14, 2)?);
    let mut at = 16;
    let mut second = 0;
    let mut millis = 0;
    if b.get(at) == Some(&b':') {
        second = num(17, 2)?;
        at = 19;
        if b.get(at) == Some(&b'.') {
            at += 1;
            let mut digits = 0;
            while let Some(d) = b.get(at).filter(|d| d.is_ascii_digit()) {
                if digits < 3 {
                    millis = millis * 10 + i64::from(d - b'0');
                }
                digits += 1;
                at += 1;
            }
            for _ in digits..3 {
                millis *= 10;
            }
        }
    }
    let offset = match b.get(at) {
        None | Some(b'Z' | b'z') => 0,
        Some(sign @ (b'+' | b'-')) => {
            let hours = num(at + 1, 2)?;
            let minutes = if b.get(at + 3) == Some(&b':') {
                num(at + 4, 2)?
            } else {
                num(at + 3, 2).unwrap_or(0)
            };
            let total = (hours * 60 + minutes) * 60_000;
            if *sign == b'+' { total } else { -total }
        }
        Some(_) => return None,
    };
    if !(1..=12).contains(&month) || !(1..=31).contains(&day) || hour > 23 || minute > 59 {
        return None;
    }
    let days = days_from_civil(year, month, day);
    let ms = ((days * 24 + hour) * 60 + minute) * 60_000 + second * 1000 + millis;
    Some(ms - offset)
}

/// Unix seconds with a fraction (a JSON number) to milliseconds; `None` for one not finite or
/// out of range (before 1970 or after 9999).
pub fn from_seconds(seconds: f64) -> Option<i64> {
    if !seconds.is_finite() || !(0.0..=253_402_300_799.0).contains(&seconds) {
        return None;
    }
    #[expect(
        clippy::cast_possible_truncation,
        reason = "the range check above keeps it well inside i64"
    )]
    let ms = (seconds * 1000.0).round() as i64;
    Some(ms)
}

/// Days since 1970-01-01 for a civil date (Howard Hinnant's algorithm).
fn days_from_civil(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let m = if month > 2 { month - 3 } else { month + 9 };
    let doy = (153 * m + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

/// The civil date of `days` since 1970-01-01: (year, month, day).
fn civil_from_days(days: i64) -> (i64, i64, i64) {
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    (year, month, day)
}

/// `YYYY-MM-DD` of `ms` (UTC).
pub fn date(ms: i64) -> String {
    let (y, m, d) = civil_from_days(ms.div_euclid(86_400_000));
    format!("{y:04}-{m:02}-{d:02}")
}

/// `YYYY-MM-DD HH:MM` of `ms` (UTC).
pub fn date_time(ms: i64) -> String {
    let minutes = ms.div_euclid(60_000).rem_euclid(24 * 60);
    format!("{} {:02}:{:02}", date(ms), minutes / 60, minutes % 60)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_forms_the_apps_write() {
        let z = parse_rfc3339("2025-03-04T10:02:03.123456Z");
        assert_eq!(z, Some(1_741_082_523_123));
        assert_eq!(parse_rfc3339("2025-03-04T15:32:03.123+05:30"), z);
        assert_eq!(parse_rfc3339("2025-03-04 10:02:03.123"), z);
        assert_eq!(parse_rfc3339("1970-01-01T00:00:00Z"), Some(0));
        assert_eq!(parse_rfc3339("2025-13-04T10:02:03Z"), None);
        assert_eq!(parse_rfc3339("yesterday"), None);
        assert_eq!(from_seconds(1_741_082_523.123_456), Some(1_741_082_523_123));
        assert_eq!(from_seconds(f64::NAN), None);
    }

    #[test]
    fn writes_dates_back() {
        assert_eq!(date_time(1_741_082_523_123), "2025-03-04 10:02");
        assert_eq!(date(0), "1970-01-01");
        assert_eq!(date(951_782_400_000), "2000-02-29");
    }
}
