from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from database import get_db
from models.schemas import TestRun, Issue, TestRunResponse, IssueResponse
from routers.auth import get_current_user

router = APIRouter(prefix="/test-runs", tags=["test_runs"])


@router.get("/{run_id}", response_model=TestRunResponse)
async def get_test_run(
    run_id: int,
    db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(TestRun)
        .where(TestRun.id == run_id)
        .options(selectinload(TestRun.issues))
    )
    run = result.scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail="Test run not found")

    return TestRunResponse(
        id=run.id,
        url=run.url,
        status=run.status,
        scan_type=run.scan_type,
        score=run.score,
        summary=run.summary,
        started_at=run.started_at,
        completed_at=run.completed_at,
        duration_seconds=run.duration_seconds,
        issues=[IssueResponse.model_validate(i) for i in run.issues]
    )


@router.get("/project/{project_id}", response_model=List[TestRunResponse])
async def get_project_runs(
    project_id: int,
    authorization: str = Header(...),
    db: AsyncSession = Depends(get_db)
):
    token = authorization.replace("Bearer ", "")
    await get_current_user(token, db)

    result = await db.execute(
        select(TestRun)
        .where(TestRun.project_id == project_id)
        .options(selectinload(TestRun.issues))
        .order_by(TestRun.started_at.desc())
    )
    runs = result.scalars().all()

    return [
        TestRunResponse(
            id=r.id,
            url=r.url,
            status=r.status,
            scan_type=r.scan_type,
            score=r.score,
            summary=r.summary,
            started_at=r.started_at,
            completed_at=r.completed_at,
            duration_seconds=r.duration_seconds,
            issues=[IssueResponse.model_validate(i) for i in r.issues]
        ) for r in runs
    ]
