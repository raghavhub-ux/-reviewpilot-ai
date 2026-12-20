import { Walkthrough } from "@/components/walkthrough";
import { Heading } from "@/components/workspace/common";
import "@/components/public-site.css";
export const metadata = { title: "Compare fixes · ReviewPilot AI" };
export default function Compare() {
  return (
    <>
      <Heading
        title="Compare fixes"
        description="Switch between the original pull request and a suggested edit. The score comes from local sample checks."
      />
      <Walkthrough />
    </>
  );
}
