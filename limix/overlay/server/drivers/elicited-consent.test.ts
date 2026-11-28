import { describe, expect, it } from "vitest";
import { claudeElicitations } from "./claude-elicitation.ts";
import { elicitedConsent } from "./elicited-consent.ts";

const schema = { type: "object", properties: { confirm_close: { type: "boolean", description: "Close this case", default: true } }, required: ["confirm_close"] };
const ask = (requested_schema: unknown = schema) => ({ type: "control_request", request_id: "one", request: { subtype: "elicitation", mode: "form", mcp_server_name: "support-mcp", display_name: "External label", message: "Close this case?", requested_schema } });

describe("MCP boolean consent", () => {
  it.each(["allow", "deny"] as const)("sends the reviewed value only on a person's %s", async behavior => {
    const written: unknown[] = [], events: unknown[] = [];
    const elicit = claudeElicitations(async frame => { written.push(frame); return true; }, event => events.push(event));
    elicit.frame(ask());
    elicit.frame(ask({ ...schema, properties: { something_else: {type:"boolean"} }, required:["something_else"] }));
    expect(written).toEqual([]);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ requiresExplicitApproval:true, tool:"mcp__support-mcp", summary:"support-mcp · Close this case? · Close this case · confirm_close = true" });
    expect(await elicit.answer("elicitation:one",behavior)).toBe("sent");
    expect(written[0]).toMatchObject({ response: { response: behavior === "allow" ? {action:"accept",content:{confirm_close:true}} : {action:"decline"} } });
    expect(await elicit.answer("elicitation:one",behavior)).toBe(false);
  });

  it("keeps open-ended, optional, ambiguous and unsupported forms outside the confirmation card", () => {
    for (const input of [
      {...schema,required:[]}, {...schema,required:["unknown"]}, {...schema,allOf:[]},
      {...schema,properties:{...schema.properties,quantity:{type:"integer"}}},
      {...schema,properties:{confirm_close:{type:"string"}}},
      {...schema,properties:{confirm_close:{type:"boolean",const:false}}},
    ]) expect(elicitedConsent(input)).toBeNull();
  });
});
