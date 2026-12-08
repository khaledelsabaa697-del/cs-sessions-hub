import { TerminalLoader } from "@/components/terminal-loader";

export default function Loading() {
  return (
    <div className="flex min-h-[40vh] items-start">
      <TerminalLoader />
    </div>
  );
}
