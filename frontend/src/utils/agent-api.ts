import { env } from "~/env";

export interface InvestigateRequest {
  chromosome: string;
  position: number;
  alternative: string;
  genome: string;
}

export interface AgentStep {
  tool: string;
  args: Record<string, unknown>;
  result: Record<string, unknown>;
}

export interface InvestigateResult {
  report: string;
  steps: AgentStep[];
}

/** Asks the variant agent to investigate one variant and returns its report and tool steps. Throws with the server's message when the request fails. */
export async function investigateVariant({
  chromosome,
  position,
  alternative,
  genome,
}: InvestigateRequest): Promise<InvestigateResult> {
  const endpoint = env.NEXT_PUBLIC_AGENT_ENDPOINT;
  if (!endpoint) {
    throw new Error(
      "The variant agent is not deployed yet. Set NEXT_PUBLIC_AGENT_ENDPOINT to the agent's /investigate URL.",
    );
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chromosome, position, alternative, genome }),
  });

  if (!response.ok) {
    let message = await response.text();
    try {
      const error = JSON.parse(message) as { detail?: string };
      message = error.detail ?? message;
    } catch {
      // Keep the response text when the server did not return JSON.
    }
    throw new Error(message || "Variant investigation failed");
  }

  return (await response.json()) as InvestigateResult;
}
