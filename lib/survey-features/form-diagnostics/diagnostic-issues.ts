import type { FormDiagnosticsStats } from "./form-diagnostics-logic";

interface DiagnosticsIssue {
  title: string;
  description: string;
  severity: "critical" | "warning" | "info";
  url?: string;
}

export function formatNumber(n: number): string {
  return n.toLocaleString();
}

export function formatSize(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return (
    Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i]
  );
}

interface DiagnosticRule extends Omit<DiagnosticsIssue, "description"> {
  metric: keyof FormDiagnosticsStats;
  above: number;
  describe(stats: FormDiagnosticsStats): string;
}
const rules: DiagnosticRule[] = [
  { metric:"uncompressedSize", above:1024 * 1024, title:"Large JSON Size", severity:"warning",
    describe:s => `The form JSON is ${formatSize(s.uncompressedSize)} as UTF-8, which may impact load times.` },
  { metric:"totalQuestions", above:100, title:"High Question Count", severity:"info",
    describe:s => `The form contains ${formatNumber(s.totalQuestions)} questions. Consider splitting it into multiple pages or forms if possible.` },
  { metric:"embeddedImagesCount", above:5, title:"Embedded Images Detected", severity:"warning",
    describe:s => {
      const size = s.embeddedImagesSizeBytes > 0 ? ` (${formatSize(s.embeddedImagesSizeBytes)} total)` : "";
      return `Found ${formatNumber(s.embeddedImagesCount)} base64 embedded images${size}. Use external URLs if possible.`;
    } },
  { metric:"logicConditionsCount", above:50, title:"Complex Logic Found", severity:"warning",
    describe:s => `The form has ${formatNumber(s.logicConditionsCount)} logic conditions. This might affect client-side performance.` },
  { metric:"fileUploadWithoutBlobCount", above:0, title:"File Upload without Blob Storage", severity:"critical",
    describe:s => `${formatNumber(s.fileUploadWithoutBlobCount)} file upload questions are storing data as text in the JSON. This can lead to massive submission sizes.` },
];

export function diagnosticIssues(stats?: FormDiagnosticsStats): DiagnosticsIssue[] {
  if (!stats) return [];
  return rules.filter(rule => stats[rule.metric] > rule.above).map(rule => ({
    title:rule.title, severity:rule.severity, description:rule.describe(stats),
  }));
}
