import { redirect } from "next/navigation";
import { account } from "@/lib/supabase/server";
import { Shell } from "@/components/workspace/shell";
import { AccountProvider } from "@/demo/provider";
export const metadata = { title: "Workspace" };
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await account();
  if (!session) redirect("/login");
  return (
    <AccountProvider
      key={session.user.id}
      userId={session.user.id}
      email={session.user.email ?? ""}
    >
      <Shell>{children}</Shell>
    </AccountProvider>
  );
}
