import asyncio
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from google.adk.runners import InMemoryRunner
from google.genai import types
from pydantic import BaseModel, Field

from . import agent

app = FastAPI(title="Variant Investigator")
app.add_middleware(CORSMiddleware, allow_origins=["http://localhost:3000"], allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(RequestValidationError)
async def _validation_error(request: Request, exc: RequestValidationError):
    # Keep the {"detail": "<message>"} contract instead of FastAPI's list-of-errors shape.
    detail = "; ".join(f"{'.'.join(map(str, e['loc'][1:]))}: {e['msg']}" for e in exc.errors())
    return JSONResponse(status_code=422, content={"detail": detail})


class InvestigateRequest(BaseModel):
    chromosome: str = Field(pattern=r"^chr[0-9XYM]+$")
    position: int = Field(gt=0)
    alternative: Literal["A", "C", "G", "T"]
    genome: Literal["hg38", "hg19"] = "hg38"


async def _investigate(req: InvestigateRequest) -> dict:
    """Run the agent on one variant and collect its tool steps and final report."""
    runner = InMemoryRunner(agent=agent.root_agent, app_name="variant_investigator")
    session = await runner.session_service.create_session(app_name="variant_investigator", user_id="web")
    prompt = (f"Investigate variant {req.chromosome}:{req.position} alternative {req.alternative} "
              f"on genome {req.genome}.")
    steps, pending, report, error = [], {}, "", None
    async for event in runner.run_async(user_id="web", session_id=session.id,
                                        new_message=types.Content(role="user", parts=[types.Part(text=prompt)])):
        for call in event.get_function_calls():
            pending[call.id] = {"tool": call.name, "args": dict(call.args or {}), "result": None}
            steps.append(pending[call.id])
        for resp in event.get_function_responses():
            if resp.id in pending:
                pending[resp.id]["result"] = resp.response
        error = event.error_message or error
        if event.is_final_response() and event.content and event.content.parts:
            report = "".join(p.text or "" for p in event.content.parts if not p.thought).strip() or report
    if not report:
        raise HTTPException(status_code=502, detail=f"Agent returned no report: {error or 'empty response'}")
    return {"report": report, "steps": steps}


@app.post("/investigate")
def investigate(req: InvestigateRequest) -> dict:
    """POST /investigate: run the variant agent and return {report, steps}; agent failures become HTTP 502."""
    # Sync endpoint: FastAPI runs it in a worker thread, so the blocking tool calls don't stall other requests.
    try:
        return asyncio.run(_investigate(req))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Agent run failed: {e}")
