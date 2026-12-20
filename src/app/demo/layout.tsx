import { DemoProvider } from "@/demo/provider";
import { Shell } from "@/components/workspace/shell";
export const metadata = { title: "Interactive demo" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <DemoProvider>
      <Shell>{children}</Shell>
    </DemoProvider>
  );
}
