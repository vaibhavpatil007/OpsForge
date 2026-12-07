import { Workspace } from "@/components/lab/Workspace";

export default function Page({ params }: { params: { slug: string } }) {
  return <Workspace slug={params.slug} />;
}
