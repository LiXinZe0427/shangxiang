package com.yunshangxiang.common;

import static com.yunshangxiang.common.Responses.map;

import java.math.BigDecimal;
import java.math.BigInteger;
import java.time.LocalDate;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/**
 * 与小程序端 / 原接口契约一致的参数校验：校验失败统一 422 VALIDATION_ERROR + {field, reason}。
 */
public final class Validators {

    private static final Pattern CLIENT_ID_PATTERN = Pattern.compile("^[A-Za-z0-9_-]{12,64}$");
    private static final Pattern PHONE_PATTERN = Pattern.compile("^1[3-9]\\d{9}$");
    private static final Pattern SMS_CODE_PATTERN = Pattern.compile("^\\d{4,8}$");
    private static final Pattern ID_PATTERN = Pattern.compile("^[1-9]\\d{0,15}$");
    private static final Pattern YEAR_PATTERN = Pattern.compile("^\\d{4}$");
    private static final Pattern DIGITS_PATTERN = Pattern.compile("^\\d+$");
    private static final Pattern DISALLOWED_CONTROL = Pattern.compile("[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F\\u007F]");
    private static final long MAX_SAFE_INTEGER = 9007199254740991L;
    private static final Set<String> TARGET_TYPES = new HashSet<String>(Arrays.asList("preset", "custom"));
    private static final Set<String> FILTERS = new HashSet<String>(Arrays.asList("all", "wish", "nowish"));

    private Validators() {
    }

    public static String requireClientId(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new ApiException(400, "CLIENT_ID_REQUIRED", "缺少设备标识，请重新打开小程序后再试");
        }
        String clientId = raw.trim();
        if (!CLIENT_ID_PATTERN.matcher(clientId).matches()) {
            throw new ApiException(400, "CLIENT_ID_INVALID", "设备标识格式不正确");
        }
        return clientId;
    }

    /**
     * 校验手机号：11 位中国大陆手机号。
     */
    public static String requirePhone(Object raw) {
        if (raw == null) {
            throw new ApiException(422, "VALIDATION_ERROR", "请填写手机号", map("field", "phone", "reason", "required"));
        }
        String phone = String.valueOf(raw).trim().replace(" ", "").replace("-", "");
        if (!PHONE_PATTERN.matcher(phone).matches()) {
            throw new ApiException(422, "VALIDATION_ERROR", "手机号格式不正确，请填写 11 位手机号",
                    map("field", "phone", "reason", "format"));
        }
        return phone;
    }

    /**
     * 校验短信验证码：4-8 位数字。
     */
    public static String requireSmsCode(Object raw) {
        if (raw == null) {
            throw new ApiException(422, "VALIDATION_ERROR", "请填写验证码", map("field", "code", "reason", "required"));
        }
        String code = String.valueOf(raw).trim();
        if (!SMS_CODE_PATTERN.matcher(code).matches()) {
            throw new ApiException(422, "VALIDATION_ERROR", "验证码格式不正确", map("field", "code", "reason", "format"));
        }
        return code;
    }

    public static Map<String, Object> ensureBody(Map<String, Object> body) {
        if (body == null) {
            throw new ApiException(400, "INVALID_BODY", "请求内容格式不正确，请提交 JSON 对象");
        }
        return body;
    }

    private static void fail(String field, String reason, String message) {
        throw new ApiException(422, "VALIDATION_ERROR", message, map("field", field, "reason", reason));
    }

    private static int charLength(String value) {
        return value.codePointCount(0, value.length());
    }

    public static String readString(Map<String, Object> body, String field, String label, int min, int max, boolean multiline) {
        Object raw = body.get(field);
        if (raw == null) {
            if (min > 0) {
                fail(field, "required", "请填写" + label);
            }
            return "";
        }
        if (!(raw instanceof String)) {
            fail(field, "type", label + "格式不正确");
        }
        String value = ((String) raw).replace("\r\n", "\n").replace('\r', '\n');
        value = DISALLOWED_CONTROL.matcher(value).replaceAll("");
        if (multiline) {
            value = value.replaceAll("[ \\t]+\\n", "\n").replaceAll("\\n{3,}", "\n\n").trim();
        } else {
            value = value.replaceAll("\\s+", " ").trim();
        }
        int length = charLength(value);
        if (length < min) {
            if (length == 0) {
                fail(field, "required", "请填写" + label);
            }
            fail(field, "too_short", label + "至少需要 " + min + " 个字");
        }
        if (length > max) {
            fail(field, "too_long", label + "不能超过 " + max + " 个字");
        }
        return value;
    }

    public static String readOptionalString(Map<String, Object> body, String field, String label, int max) {
        Object raw = body.get(field);
        if (raw == null) {
            return null;
        }
        if (raw instanceof String && ((String) raw).trim().isEmpty()) {
            return null;
        }
        return readString(body, field, label, 0, max, false);
    }

    private static Long integralLong(Object raw) {
        if (raw instanceof Integer || raw instanceof Long || raw instanceof Short || raw instanceof Byte) {
            return ((Number) raw).longValue();
        }
        if (raw instanceof BigInteger) {
            BigInteger value = (BigInteger) raw;
            if (value.compareTo(BigInteger.valueOf(Long.MAX_VALUE)) > 0
                    || value.compareTo(BigInteger.valueOf(Long.MIN_VALUE)) < 0) {
                return null;
            }
            return value.longValue();
        }
        if (raw instanceof BigDecimal) {
            try {
                BigDecimal value = (BigDecimal) raw;
                if (value.abs().compareTo(BigDecimal.valueOf(MAX_SAFE_INTEGER)) > 0) {
                    return null;
                }
                return value.longValueExact();
            } catch (ArithmeticException ex) {
                return null;
            }
        }
        if (raw instanceof Double || raw instanceof Float) {
            double value = ((Number) raw).doubleValue();
            if (Double.isNaN(value) || Double.isInfinite(value) || value != Math.rint(value)) {
                return null;
            }
            if (Math.abs(value) > (double) MAX_SAFE_INTEGER) {
                return null;
            }
            return (long) value;
        }
        return null;
    }

    private static Integer readYear(Map<String, Object> body, String field, String label) {
        Object raw = body.get(field);
        if (raw == null || "".equals(raw)) {
            return null;
        }
        String text;
        if (raw instanceof Number) {
            Long integral = integralLong(raw);
            text = integral != null ? String.valueOf(integral) : String.valueOf(raw);
        } else if (raw instanceof String) {
            text = (String) raw;
        } else {
            text = null;
        }
        if (text == null || !YEAR_PATTERN.matcher(text).matches()) {
            fail(field, "format", label + "请填写四位年份，例如 1932");
        }
        int year = Integer.parseInt(text);
        int maxYear = LocalDate.now().getYear();
        if (year < 1800 || year > maxYear) {
            fail(field, "range", label + "需在 1800 至 " + maxYear + " 年之间");
        }
        return year;
    }

    public static long parseId(Object raw, String label) {
        String text;
        if (raw instanceof Number) {
            Long integral = integralLong(raw);
            text = integral != null ? String.valueOf(integral) : String.valueOf(raw);
        } else if (raw instanceof String) {
            text = (String) raw;
        } else {
            text = null;
        }
        if (text == null || !ID_PATTERN.matcher(text).matches()) {
            throw new ApiException(400, "INVALID_ID", label + "格式不正确");
        }
        long value;
        try {
            value = Long.parseLong(text);
        } catch (NumberFormatException ex) {
            throw new ApiException(400, "INVALID_ID", label + "格式不正确");
        }
        if (value > MAX_SAFE_INTEGER) {
            throw new ApiException(400, "INVALID_ID", label + "格式不正确");
        }
        return value;
    }

    public static CustomDeityInput validateCustomDeityInput(Map<String, Object> body) {
        String name = readString(body, "name", "姓名或称呼", 1, 20, false);
        String relation = readString(body, "relation", "与您的关系", 1, 12, false);
        Integer birthYear = readYear(body, "birthYear", "出生年份");
        Integer deathYear = readYear(body, "deathYear", "逝世年份");
        String note = readOptionalString(body, "note", "生平短句", 120);
        if (birthYear != null && deathYear != null && deathYear < birthYear) {
            fail("deathYear", "range", "逝世年份不能早于出生年份");
        }
        return new CustomDeityInput(name, relation, birthYear, deathYear, note);
    }

    public static String validateWishInput(Map<String, Object> body) {
        return readString(body, "content", "祈愿留言", 1, 200, true);
    }

    public static OfferingInput validateOfferingInput(Map<String, Object> body) {
        Object targetType = body.get("targetType");
        if (!(targetType instanceof String) || !TARGET_TYPES.contains(targetType)) {
            fail("targetType", "enum", "祭拜对象类型不正确");
        }
        long targetId = parseId(body.get("targetId"), "祭拜对象");
        int incenseCount = 3;
        Object rawCount = body.get("incenseCount");
        if (rawCount != null) {
            Long count = integralLong(rawCount);
            if (count == null || count < 1 || count > 9) {
                fail("incenseCount", "range", "敬香支数需为 1 至 9 之间的整数");
            }
            incenseCount = count.intValue();
        }
        // 祈愿先于点香填写，随本次上香一并落库；不传或留空表示暂不留言
        String wishContent = null;
        if (body.get("wishContent") != null) {
            wishContent = readString(body, "wishContent", "祈愿留言", 1, 200, true);
        }
        return new OfferingInput((String) targetType, targetId, incenseCount, wishContent);
    }

    public static int validateKnockCount(Map<String, Object> body) {
        Object raw = body.get("count");
        if (raw == null) {
            return 1;
        }
        Long count = integralLong(raw);
        if (count == null || count < 1 || count > 40) {
            fail("count", "range", "单次敲击次数需为 1 至 40 之间的整数");
        }
        return count.intValue();
    }

    public static ListQuery parseListQuery(String pageRaw, String pageSizeRaw, String filterRaw) {
        int page = parseBounded(pageRaw, 1, 1, 100000, true);
        int pageSize = parseBounded(pageSizeRaw, 20, 1, 50, true);
        String filter = (filterRaw == null || filterRaw.isEmpty()) ? "all" : filterRaw;
        if (!FILTERS.contains(filter)) {
            throw new ApiException(400, "INVALID_QUERY", "筛选条件仅支持 all、wish、nowish");
        }
        return new ListQuery(page, pageSize, filter);
    }

    private static int parseBounded(String raw, int fallback, int min, int max, boolean emptyAsFallback) {
        if (raw == null || (emptyAsFallback && raw.isEmpty())) {
            return fallback;
        }
        if (!DIGITS_PATTERN.matcher(raw).matches()) {
            throw new ApiException(400, "INVALID_QUERY", "分页参数格式不正确");
        }
        long value;
        try {
            value = Long.parseLong(raw);
        } catch (NumberFormatException ex) {
            throw new ApiException(400, "INVALID_QUERY", "分页参数需在 " + min + " 至 " + max + " 之间");
        }
        if (value < min || value > max) {
            throw new ApiException(400, "INVALID_QUERY", "分页参数需在 " + min + " 至 " + max + " 之间");
        }
        return (int) value;
    }

    public static final class CustomDeityInput {
        private final String name;
        private final String relation;
        private final Integer birthYear;
        private final Integer deathYear;
        private final String note;

        public CustomDeityInput(String name, String relation, Integer birthYear, Integer deathYear, String note) {
            this.name = name;
            this.relation = relation;
            this.birthYear = birthYear;
            this.deathYear = deathYear;
            this.note = note;
        }

        public String getName() {
            return name;
        }

        public String getRelation() {
            return relation;
        }

        public Integer getBirthYear() {
            return birthYear;
        }

        public Integer getDeathYear() {
            return deathYear;
        }

        public String getNote() {
            return note;
        }
    }

    public static final class OfferingInput {
        private final String targetType;
        private final long targetId;
        private final int incenseCount;
        private final String wishContent;

        public OfferingInput(String targetType, long targetId, int incenseCount, String wishContent) {
            this.targetType = targetType;
            this.targetId = targetId;
            this.incenseCount = incenseCount;
            this.wishContent = wishContent;
        }

        public String getTargetType() {
            return targetType;
        }

        public long getTargetId() {
            return targetId;
        }

        public int getIncenseCount() {
            return incenseCount;
        }

        public String getWishContent() {
            return wishContent;
        }
    }

    public static final class ListQuery {
        private final int page;
        private final int pageSize;
        private final String filter;

        public ListQuery(int page, int pageSize, String filter) {
            this.page = page;
            this.pageSize = pageSize;
            this.filter = filter;
        }

        public int getPage() {
            return page;
        }

        public int getPageSize() {
            return pageSize;
        }

        public String getFilter() {
            return filter;
        }
    }
}
