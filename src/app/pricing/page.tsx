import {
  Frame,
  Intro,
  Close,
  Plans,
  Questions,
} from "@/components/public-site";

import { publicMeta } from "@/lib/public-site";
export const metadata = publicMeta("/pricing");
export default function Page() {
  return (
    <Frame>
      <Intro label="Plans" title="Free and Pro">
        Both plans use the same review tools. The monthly credit allowance
        changes when metering is enabled.
      </Intro>
      <Plans />
      <Questions />
      <Close />
    </Frame>
  );
}
