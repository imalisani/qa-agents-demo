package lab.foundation;

import com.fasterxml.jackson.core.JsonFactory;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.StreamReadFeature;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.networknt.schema.InputFormat;
import com.networknt.schema.Schema;
import com.networknt.schema.SchemaRegistry;
import com.networknt.schema.dialect.Dialects;
import java.io.IOException;
import java.math.BigDecimal;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.DateTimeException;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeFormatterBuilder;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;

public final class Conformance {
    private static final BigInteger MAX_INT = BigInteger.valueOf(9007199254740991L);
    private static final ObjectMapper JSON = new ObjectMapper(JsonFactory.builder()
        .enable(StreamReadFeature.STRICT_DUPLICATE_DETECTION).build())
        .enable(DeserializationFeature.FAIL_ON_TRAILING_TOKENS);
    private static final java.time.format.DateTimeFormatter TIMESTAMPS =
        new DateTimeFormatterBuilder().appendInstant(3).toFormatter();

    private Conformance() { }

    static JsonNode parse(String raw) throws IOException {
        if (raw.getBytes(StandardCharsets.UTF_8).length > 262144) throw new IllegalArgumentException("SIZE");
        JsonNode value;
        try {
            value = JSON.readTree(raw);
        } catch (JsonProcessingException error) {
            String message = error.getOriginalMessage();
            if (message.startsWith("Duplicate field")) throw new IllegalArgumentException("DUPLICATE_KEY");
            if (message.contains("nesting depth")) throw new IllegalArgumentException("DEPTH");
            if (message.startsWith("Number value length")) throw new IllegalArgumentException("NUMBER");
            throw new IllegalArgumentException("JSON");
        }
        if (value == null || value.isMissingNode()) throw new IllegalArgumentException("JSON");
        checkWire(value, 0);
        return value;
    }

    private static void checkUnicode(String value) {
        for (int i = 0; i < value.length(); i++) {
            char unit = value.charAt(i);
            if (Character.isHighSurrogate(unit)) {
                if (i + 1 >= value.length() || !Character.isLowSurrogate(value.charAt(++i))) {
                    throw new IllegalArgumentException("UNICODE");
                }
            } else if (Character.isLowSurrogate(unit)) {
                throw new IllegalArgumentException("UNICODE");
            }
        }
    }

    private static void checkWire(JsonNode value, int depth) {
        if (value.isTextual()) checkUnicode(value.textValue());
        if (value.isNumber() && (!value.isIntegralNumber() || value.bigIntegerValue().abs().compareTo(MAX_INT) > 0)) {
            throw new IllegalArgumentException("NUMBER");
        }
        if (value.isContainerNode()) {
            if (depth >= 32) throw new IllegalArgumentException("DEPTH");
            value.fieldNames().forEachRemaining(Conformance::checkUnicode);
            for (JsonNode child : value) checkWire(child, depth + 1);
        }
    }

    private static String quote(String value) {
        StringBuilder out = new StringBuilder("\"");
        for (int i = 0; i < value.length(); i++) {
            char unit = value.charAt(i);
            switch (unit) {
                case '\\' -> out.append("\\\\");
                case '"' -> out.append("\\\"");
                case '\b' -> out.append("\\b");
                case '\t' -> out.append("\\t");
                case '\n' -> out.append("\\n");
                case '\f' -> out.append("\\f");
                case '\r' -> out.append("\\r");
                default -> {
                    if (unit < 32) out.append(String.format("\\u%04x", (int) unit));
                    else out.append(unit);
                }
            }
        }
        return out.append('"').toString();
    }

    static String canonical(JsonNode value) {
        if (value.isTextual()) return quote(value.textValue());
        if (value.isArray()) {
            List<String> items = new ArrayList<>();
            value.forEach(item -> items.add(canonical(item)));
            return "[" + String.join(",", items) + "]";
        }
        if (value.isObject()) {
            List<String> keys = new ArrayList<>();
            value.fieldNames().forEachRemaining(keys::add);
            Collections.sort(keys);
            List<String> items = new ArrayList<>();
            for (String key : keys) items.add(quote(key) + ":" + canonical(value.get(key)));
            return "{" + String.join(",", items) + "}";
        }
        return value.toString();
    }

    static String digest(JsonNode node) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(canonical(node).getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (NoSuchAlgorithmException error) {
            throw new IllegalStateException(error);
        }
    }

    private static String text(JsonNode node, String key) { return node.path(key).asText(); }

    private static boolean equal(JsonNode a, String first, JsonNode b, String second) {
        return a.path(first).equals(b.path(second));
    }

    private static boolean validTime(JsonNode value) {
        try {
            return value.isTextual() && value.textValue().length() == 24 && !value.textValue().startsWith("0000") &&
                TIMESTAMPS.format(Instant.parse(value.textValue())).equals(value.textValue());
        } catch (DateTimeException error) {
            return false;
        }
    }

    private static boolean earlier(JsonNode a, JsonNode b) { return a.asText().compareTo(b.asText()) < 0; }

    private static boolean optionalMatch(JsonNode a, JsonNode b, String key) {
        return !a.has(key) || equal(a, key, b, key);
    }

    private static boolean validReference(JsonNode ref, JsonNode context) {
        JsonNode known = context.path("references").path(text(ref, "id"));
        return known.isObject() && equal(known, "type", ref, "type") && equal(known, "runId", context, "runId") &&
            optionalMatch(known, context, "taskId") && optionalMatch(known, context, "correlationId");
    }

    private static boolean validReferences(Iterable<JsonNode> refs, JsonNode context) {
        for (JsonNode ref : refs) if (!validReference(ref, context)) return false;
        return true;
    }

    private static String semantic(String name, JsonNode d, JsonNode c) {
        if (!equal(d, "runId", c, "runId") || !optionalMatch(d, c, "taskId") || !optionalMatch(d, c, "correlationId")) return "SCOPE";
        if (!validReferences(d.path("evidenceRefs"), c)) return "REFERENCE";
        return switch (name) {
            case "workflow-state" -> workflow(d, c);
            case "agent-message" -> message(d, c);
            case "tool-invocation" -> invocation(d, c);
            case "execution-receipt" -> receipt(d, c);
            case "human-approval" -> approval(d, c);
            case "evaluation-result" -> evaluation(d, c);
            default -> throw new IllegalStateException("Unhandled contract");
        };
    }

    private static String invocation(JsonNode d, JsonNode c) {
        JsonNode ref = d.path("authorizationRef");
        if (!validReference(ref, c)) return "REFERENCE";
        JsonNode authority = c.path("references").path(text(ref,"id"));
        if (!equal(authority, "taskId", d, "taskId") || !equal(authority, "correlationId", d, "correlationId")) {
            return "REFERENCE";
        }
        ObjectNode logical = JSON.createObjectNode().put("algorithm", "jcs-integer-v1");
        for (String key : List.of("toolId","toolVersion","capability","scope","input")) logical.set(key,d.get(key));
        String expected = text(authority, "fingerprint");
        return digest(logical).equals(expected) ? "OK" : "AUTHORITY";
    }

    private static String workflow(JsonNode d, JsonNode c) {
        JsonNode budget = d.path("budget").path("wallMs");
        if (budget.path("reserved").asLong() + budget.path("used").asLong() > budget.path("limit").asLong()) return "BUDGET";
        for (String key : List.of("decisions", "approvals", "checkpointRefs")) {
            if (!validReferences(d.path(key), c)) return "REFERENCE";
        }
        for (JsonNode item : d.path("confirmedRequirements")) {
            if (!validReferences(List.of(item.path("sourceRef"), item.path("decisionRef")), c)) return "REFERENCE";
        }
        for (JsonNode item : d.path("ambiguities")) if (!validReference(item.path("sourceRef"), c)) return "REFERENCE";
        for (JsonNode item : d.path("risks")) if (!validReference(item.path("basisRef"), c)) return "REFERENCE";
        return "OK";
    }

    private static String message(JsonNode d, JsonNode c) {
        if (!validTime(d.path("timestamp"))) return "TIME";
        if (!equal(d, "producer", c, "principal") || !equal(d, "validationStatus", c, "validationStatus")) return "AUTHORITY";
        if (c.path("rootMessage").asBoolean(false) == d.has("causationId")) return "REFERENCE";
        if (d.has("causationId") && !validReference(JSON.createObjectNode().put("id", text(d, "causationId")).put("type", "event"), c)) {
            return "REFERENCE";
        }
        if (c.hasNonNull("seenMessageDigest") && !text(c, "seenMessageDigest").equals(digest(d))) return "MESSAGE_CONFLICT";
        return "OK";
    }

    private static String receipt(JsonNode d, JsonNode c) {
        JsonNode inv = c.path("invocation");
        if (!inv.isObject() || !equal(d, "invocationId", inv, "id") || !equal(d, "attempt", inv, "attempt") ||
                !equal(d, "environmentRef", inv, "environmentRef") || !equal(d, "commitSha", inv, "commit") ||
                !equal(d, "workingTreeDirty", inv, "workingTreeDirty")) return "SCOPE";
        if (!equal(d, "producer", inv, "producer")) return "PRODUCER";
        if (!equal(d, "mode", inv, "mode") || !equal(d, "dataClass", inv, "dataClass")) return "MODE";
        JsonNode started = d.path("startedAt"), ended = d.path("endedAt"), recorded = d.path("recordedAt");
        if (!validTime(recorded) || (!started.isMissingNode() && (!validTime(started) || earlier(recorded, started))) ||
                (!ended.isMissingNode() && (!validTime(ended) || earlier(ended, started) || earlier(recorded, ended) ||
                Duration.between(Instant.parse(started.asText()), Instant.parse(ended.asText())).toMillis() != d.path("durationMs").asLong()))) return "TIME";
        JsonNode s = d.path("resultSummary");
        long pass = s.path("passed").asLong(), fail = s.path("failed").asLong(), count = s.path("executedCases").asLong();
        if (pass + fail != count) return "COUNTS";
        Set<String> seen = new HashSet<>();
        for (JsonNode a : d.path("artifacts")) if (!seen.add(text(a, "id"))) return "DUPLICATE_ARTIFACT";
        String status = text(d, "executionStatus"), mode = text(d, "mode");
        boolean notRun = Set.of("DENIED", "NOT_RUN").contains(status);
        boolean noData = text(d, "dataClass").equals("NOT_APPLICABLE");
        if (notRun != mode.equals("NOT_DISPATCHED")) return "MODE";
        if (notRun && (!noData || !seen.isEmpty() || count != 0 ||
            List.of("startedAt","endedAt","durationMs","exitCode","logicalScenarioId","runnerTestId").stream().anyMatch(d::has) ||
            (s.has("caseStatus") && !text(s,"caseStatus").equals("NOT_RUN")))) return "DENIAL";
        if (!notRun && noData) return "MODE";
        if (!status.equals("COMPLETED") && (count != 0 ||
            (s.has("caseStatus") && !Set.of("NOT_RUN","INVALID_EVIDENCE").contains(text(s,"caseStatus"))))) return "COUNTS";
        if ((text(s,"caseStatus").equals("PASSED") && (pass != 1 || fail != 0)) ||
            (text(s,"caseStatus").equals("FAILED") && (pass != 0 || fail != 1))) return "COUNTS";
        if (status.equals("COMPLETED") && mode.equals("REAL_EXECUTION") && seen.isEmpty()) return "EVIDENCE";
        return "OK";
    }

    private static String approval(JsonNode d, JsonNode c) {
        JsonNode grant = c.path("approvals");
        if (!grant.isObject() || !equal(d, "authorizedIdentity", grant, "principal") ||
            !equal(d, "approvedBy", grant, "approver") || !equal(d, "actionFingerprint", grant, "fingerprint") ||
            !equal(d, "authorizedScope", grant, "scope")) return "AUTHORITY";
        JsonNode issued = d.path("issuedAt"), expires = d.path("expiresAt"), now = c.path("now");
        if (!validTime(issued) || !validTime(expires) || !validTime(now) || !earlier(issued, expires) || earlier(now, issued)) return "TIME";
        if (d.has("revocation")) {
            JsonNode at = d.path("revocation").path("at");
            if (!validTime(at) || earlier(at, issued) || earlier(now, at)) return "TIME";
        }
        JsonNode log = d.path("consumptionLog");
        for (JsonNode entry : log) {
            JsonNode at = entry.path("at");
            if (!validTime(at) || earlier(at, issued) || !earlier(at, expires) || earlier(now, at)) return "TIME";
        }
        String status = text(d, "status");
        if (status.equals("APPROVED") && !earlier(now, expires)) return "EXPIRED";
        if ((status.equals("CONSUMED") && log.size() != 1) ||
            (log.size() == 1 && !Set.of("CONSUMED","REVOKED").contains(status)) ||
            (d.has("revocation") && log.size() == 1 && earlier(d.path("revocation").path("at"),log.get(0).path("at"))) ||
            (status.equals("EXPIRED") && earlier(now, expires))) return "APPROVAL_STATE";
        return "OK";
    }

    private static String evaluation(JsonNode d, JsonNode c) {
        if (!validReference(d.path("targetRef"), c)) return "REFERENCE";
        boolean decisive = Set.of("PASS", "FAIL").contains(text(d, "verdict"));
        if (decisive && d.path("evidenceRefs").isEmpty()) return "EVIDENCE";
        JsonNode scale = d.path("metric").path("scale");
        BigDecimal lo = new BigDecimal(text(scale, "min")), hi = new BigDecimal(text(scale, "max"));
        if (lo.compareTo(hi) >= 0) return "METRIC";
        if (d.has("score")) {
            BigDecimal score = new BigDecimal(text(d, "score"));
            if (!decisive || score.compareTo(lo) < 0 || score.compareTo(hi) > 0) return "METRIC";
        }
        return "OK";
    }

    public static void main(String[] args) throws IOException {
        Path fixtures = Path.of(args[0]);
        Path base = fixtures.toAbsolutePath().getParent();
        JsonNode manifest = JSON.readTree(Files.readString(base.resolve("registry.json")));
        SchemaRegistry registry = SchemaRegistry.withDialect(Dialects.getDraft7());
        Map<String, Schema> validators = new HashMap<>();
        var files = manifest.path("contracts").fields();
        while (files.hasNext()) {
            var entry = files.next();
            String raw = Files.readString(base.resolve(entry.getValue().asText()));
            JsonNode schema = JSON.readTree(raw);
            if (!equal(schema, "$schema", manifest, "dialect")) throw new IOException("Unexpected schema dialect");
            validators.put(entry.getKey(), registry.getSchema(raw, InputFormat.JSON));
        }

        ObjectNode report = JSON.createObjectNode().put("language", "java").put("version", System.getProperty("java.version"));
        var rows = report.putArray("rows");
        JsonNode corpus = JSON.readTree(Files.readString(fixtures));
        for (JsonNode test : corpus.path("cases")) {
            ObjectNode row = rows.addObject().put("id", text(test, "id"));
            String name = text(test, "contract");
            String raw = text(test, "input");
            JsonNode value;
            try { value = parse(raw); }
            catch (IllegalArgumentException error) {
                row.put("stage", "wire").put("code", error.getMessage());
                continue;
            }
            Schema schema = validators.get(name);
            if (name.equals("canonical")) {
                row.put("stage", "accepted").put("code", "OK").put("digest", digest(value));
            } else if (schema == null) {
                row.put("stage", "structural").put("code", "CONTRACT");
            } else if (value.path("schemaVersion").isIntegralNumber() && value.path("schemaVersion").asLong() != 1) {
                row.put("stage", "structural").put("code", "VERSION");
            } else if (!schema.validate(raw, InputFormat.JSON).isEmpty()) {
                row.put("stage", "structural").put("code", "SCHEMA");
            } else {
                JsonNode context = test.has("context") ? test.path("context") : corpus.path("defaultContext");
                String code = semantic(name, value, context);
                row.put("stage", code.equals("OK") ? "accepted" : "semantic").put("code", code);
            }
        }
        System.out.println(JSON.writeValueAsString(report));
    }
}
