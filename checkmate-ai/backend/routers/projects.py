import secrets
from typing import List
from fastapi import APIRouter, Depends, HTTPException, Header
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from database import get_db
from models.schemas import Project, TestRun, ProjectCreate, ProjectResponse
from routers.auth import get_current_user

router = APIRouter(prefix="/projects", tags=["projects"])


@router.get("/", response_model=List[ProjectResponse])
async def list_projects(
    authorization: str = Header(...),
    db: AsyncSession = Depends(get_db)
):
    token = authorization.replace("Bearer ", "")
    user = await get_current_user(token, db)

    result = await db.execute(
        select(Project).where(Project.owner_id == user.id)
    )
    projects = result.scalars().all()

    responses = []
    for p in projects:
        runs_result = await db.execute(
            select(TestRun).where(TestRun.project_id == p.id)
        )
        runs = runs_result.scalars().all()
        last_score = runs[-1].score if runs else None

        responses.append(ProjectResponse(
            id=p.id,
            name=p.name,
            url=p.url,
            description=p.description,
            created_at=p.created_at,
            webhook_secret=p.webhook_secret,
            total_runs=len(runs),
            last_score=last_score
        ))

    return responses


@router.post("/", response_model=ProjectResponse)
async def create_project(
    data: ProjectCreate,
    authorization: str = Header(...),
    db: AsyncSession = Depends(get_db)
):
    token = authorization.replace("Bearer ", "")
    user = await get_current_user(token, db)

    project = Project(
        name=data.name,
        url=data.url,
        description=data.description,
        owner_id=user.id,
        webhook_secret=secrets.token_hex(16)
    )
    db.add(project)
    await db.commit()
    await db.refresh(project)

    return ProjectResponse(
        id=project.id,
        name=project.name,
        url=project.url,
        description=project.description,
        created_at=project.created_at,
        webhook_secret=project.webhook_secret,
        total_runs=0,
        last_score=None
    )


@router.get("/{project_id}", response_model=ProjectResponse)
async def get_project(
    project_id: int,
    authorization: str = Header(...),
    db: AsyncSession = Depends(get_db)
):
    token = authorization.replace("Bearer ", "")
    user = await get_current_user(token, db)

    project = await db.get(Project, project_id)
    if not project or project.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    runs_result = await db.execute(
        select(TestRun).where(TestRun.project_id == project_id)
    )
    runs = runs_result.scalars().all()

    return ProjectResponse(
        id=project.id,
        name=project.name,
        url=project.url,
        description=project.description,
        created_at=project.created_at,
        webhook_secret=project.webhook_secret,
        total_runs=len(runs),
        last_score=runs[-1].score if runs else None
    )


@router.delete("/{project_id}")
async def delete_project(
    project_id: int,
    authorization: str = Header(...),
    db: AsyncSession = Depends(get_db)
):
    token = authorization.replace("Bearer ", "")
    user = await get_current_user(token, db)

    project = await db.get(Project, project_id)
    if not project or project.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")

    await db.delete(project)
    await db.commit()
    return {"ok": True}
