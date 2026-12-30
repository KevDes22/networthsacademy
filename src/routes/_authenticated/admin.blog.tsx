import { createFileRoute, redirect } from "@tanstack/react-router";
import { DashboardPage } from "@/components/academy-dashboard";
import { getAccount } from "@/lib/academy.functions";
import { pageHead } from "@/lib/academy";
export const Route = createFileRoute("/_authenticated/admin/blog")({
  head: () =>
    pageHead("Blog management", "Manage Networths Academy blog articles."),
  loader: async ({ context }) => {
    const account = await context.queryClient.ensureQueryData({
      queryKey: ["account"],
      queryFn: () => getAccount(),
    });
    if (!account.isAdmin) throw redirect({ to: "/dashboard" });
    return account;
  },
  component: AdminBlogPage,
});

function AdminBlogPage() {
  return <DashboardPage account={Route.useLoaderData()} view="blog" />;
}
