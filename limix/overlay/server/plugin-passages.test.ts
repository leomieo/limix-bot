import { expect,it } from "vitest";
import { searchPluginResource } from "./plugin-passages.ts";

it("ranks Vietnamese references by distinct query terms and keeps source line numbers",()=>{
  const text="Các điều khoản chung\n".repeat(900)+"Phí\nĐỔI phí đổi\nPhí đổi\nĐổi";
  const expected=[{line:902,text:"ĐỔI phí đổi"},{line:903,text:"Phí đổi"},{line:901,text:"Phí"}];
  for (const native of [true,false]) {
    expect(searchPluginResource("rev1",text,"phí đổi phí",native)).toEqual(expected);
    expect(searchPluginResource("rev1",text,"không-khớp",native)).toEqual([]);
    expect(searchPluginResource("rev2","đổi\n".repeat(4000),"đổi",native)).toHaveLength(3);
  }
});
