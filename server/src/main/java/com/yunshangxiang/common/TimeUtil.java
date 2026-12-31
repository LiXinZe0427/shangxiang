package com.yunshangxiang.common;

import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;

public final class TimeUtil {

    private static final ZoneOffset UTC = ZoneOffset.UTC;
    private static final ZoneOffset SHANGHAI = ZoneOffset.ofHours(8);
    private static final DateTimeFormatter ISO_MS =
            DateTimeFormatter.ofPattern("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'").withZone(UTC);

    private TimeUtil() {
    }

    public static String toIso(LocalDateTime utcDateTime) {
        if (utcDateTime == null) {
            return null;
        }
        return ISO_MS.format(utcDateTime.toInstant(UTC));
    }

    public static String toIso(Instant instant) {
        return instant == null ? null : ISO_MS.format(instant);
    }

    public static LocalDateTime toUtcLocal(Instant instant) {
        return LocalDateTime.ofInstant(instant, UTC);
    }

    public static Instant fromUtcLocal(LocalDateTime utcDateTime) {
        return utcDateTime == null ? null : utcDateTime.toInstant(UTC);
    }

    /**
     * 北京时间（UTC+8）自然日：日界与上香资格窗口均由此计算，不信任客户端时区。
     */
    public static FortuneDay shanghaiDay(Instant now) {
        ZonedDateTime shanghaiTime = now.atZone(UTC).withZoneSameInstant(ZoneId.of("Asia/Shanghai"));
        LocalDate day = shanghaiTime.toLocalDate();
        Instant start = day.atStartOfDay(SHANGHAI).toInstant();
        Instant end = day.plusDays(1).atStartOfDay(SHANGHAI).toInstant();
        return new FortuneDay(day.toString(), start, end);
    }

    public static final class FortuneDay {
        private final String day;
        private final Instant startUtc;
        private final Instant endUtc;

        public FortuneDay(String day, Instant startUtc, Instant endUtc) {
            this.day = day;
            this.startUtc = startUtc;
            this.endUtc = endUtc;
        }

        public String getDay() {
            return day;
        }

        public Instant getStartUtc() {
            return startUtc;
        }

        public Instant getEndUtc() {
            return endUtc;
        }
    }
}
