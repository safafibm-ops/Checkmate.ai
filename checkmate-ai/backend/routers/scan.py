import asyncio
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Header
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from typing import Optional

from database import get_db
from models.schemas import TestRun, Issue, QuickScanRequest, DeepScanRequest
from agents.checkmate_agent import quick_scan, deep_scan

router = APIRouter(prefix="/scan", tags=["scan"])


@router.post("/quick/stream")
async def quick_scan_stream(
    request: QuickScanRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Run a quick scan and stream results via Server-Sent Events.
    No auth required — this is the free lead-magnet scan.
    """
    if not request.url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="URL must start with http:// or https://")

    # Create a pending TestRun record
    run = TestRun(
        url=request.url,
        status="running",
        scan_type="quick"
    )
    db.add(run)
    await db.commit()
    await db.refresh(run)
    run_id = run.id

    async def generate():
        import json
        final_data = None
        try:
            async for chunk in quick_scan(request.url):
                yield chunk
                # Parse the final "complete" event to save to DB
                if '"type": "complete"' in chunk or '"type":"complete"' in chunk:
                    try:
                        data_str = chunk.replace("data: ", "").strip()
                        final_data = json.loads(data_str)
                    except Exception:
                        pass

        except Exception as e:
            yield f'data: {{"type": "error", "message": "{str(e)}"}}\n\n'

        # Save results to database
        if final_data:
            try:
                async with db.begin():
                    run_obj = await db.get(TestRun, run_id)
                    if run_obj:
                        run_obj.status = "completed"
                        run_obj.score = final_data.get("score")
                        run_obj.summary = final_data.get("summary")
                        run_obj.completed_at = datetime.utcnow()
                        run_obj.duration_seconds = final_data.get("load_time", 0)

                        for issue_data in final_data.get("issues", []):
                            issue = Issue(
                                test_run_id=run_id,
                                title=issue_data.get("title", ""),
                                description=issue_data.get("description", ""),
                                severity=issue_data.get("severity", "info"),
                                category=issue_data.get("category", "functional"),
                                reproduction_steps=issue_data.get("reproduction_steps"),
                                suggested_fix_code=issue_data.get("suggested_fix_code"),
                                screenshot_b64=issue_data.get("screenshot_b64"),
                                url=issue_data.get("url", request.url)
                            )
                            db.add(issue)
            except Exception:
                pass

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Test-Run-Id": str(run_id),
        }
    )


@router.post("/deep/stream")
async def deep_scan_stream(
    request: DeepScanRequest,
    authorization: Optional[str] = Header(None),
    db: AsyncSession = Depends(get_db)
):
    """
    Run a deep AI-powered scan and stream results via SSE.
    Auth required for deep scans.
    """
    if not request.url.startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="URL must start with http:// or https://")

    run = TestRun(
        url=request.url,
        status="running",
        scan_type="deep" if not request.custom_scenario else "custom",
        project_id=request.project_id,
        custom_scenario=request.custom_scenario
    )
    db.add(run)
    await db.commit()
    await db.refresh(run)
    run_id = run.id

    async def generate():
        import json
        final_data = None
        try:
            async for chunk in deep_scan(request.url, run_id, request.custom_scenario):
                yield chunk
                if '"type": "complete"' in chunk or '"type":"complete"' in chunk:
                    try:
                        data_str = chunk.replace("data: ", "").strip()
                        final_data = json.loads(data_str)
                    except Exception:
                        pass
        except Exception as e:
            yield f'data: {{"type": "error", "message": "{str(e)}"}}\n\n'

        if final_data:
            try:
                async with db.begin():
                    run_obj = await db.get(TestRun, run_id)
                    if run_obj:
                        run_obj.status = "completed"
                        run_obj.score = final_data.get("score")
                        run_obj.summary = final_data.get("summary")
                        run_obj.completed_at = datetime.utcnow()

                        for issue_data in final_data.get("issues", []):
                            issue = Issue(
                                test_run_id=run_id,
                                title=issue_data.get("title", ""),
                                description=issue_data.get("description", ""),
                                severity=issue_data.get("severity", "info"),
                                category=issue_data.get("category", "functional"),
                                reproduction_steps=issue_data.get("reproduction_steps"),
                                suggested_fix_code=issue_data.get("suggested_fix_code"),
                                screenshot_b64=issue_data.get("screenshot_b64"),
                                url=issue_data.get("url", request.url)
                            )
                            db.add(issue)
            except Exception:
                pass

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Test-Run-Id": str(run_id),
        }
    )
