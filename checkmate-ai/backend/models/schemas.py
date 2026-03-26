from datetime import datetime
from typing import Optional, List
from sqlalchemy import String, Integer, Float, DateTime, ForeignKey, Text, Boolean
from sqlalchemy.orm import Mapped, mapped_column, relationship
from pydantic import BaseModel, EmailStr
from database import Base


# ─── SQLAlchemy ORM Models ────────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    hashed_password: Mapped[str] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    projects: Mapped[List["Project"]] = relationship("Project", back_populates="owner")


class Project(Base):
    __tablename__ = "projects"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    name: Mapped[str] = mapped_column(String(255))
    url: Mapped[str] = mapped_column(String(2048))
    description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    webhook_secret: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    owner: Mapped["User"] = relationship("User", back_populates="projects")
    test_runs: Mapped[List["TestRun"]] = relationship("TestRun", back_populates="project")


class TestRun(Base):
    __tablename__ = "test_runs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    project_id: Mapped[Optional[int]] = mapped_column(ForeignKey("projects.id"), nullable=True)
    url: Mapped[str] = mapped_column(String(2048))
    status: Mapped[str] = mapped_column(String(32), default="pending")  # pending|running|completed|failed
    scan_type: Mapped[str] = mapped_column(String(32), default="quick")  # quick|deep|custom
    score: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    custom_scenario: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    completed_at: Mapped[Optional[datetime]] = mapped_column(DateTime, nullable=True)
    duration_seconds: Mapped[Optional[float]] = mapped_column(Float, nullable=True)

    project: Mapped[Optional["Project"]] = relationship("Project", back_populates="test_runs")
    issues: Mapped[List["Issue"]] = relationship("Issue", back_populates="test_run")


class Issue(Base):
    __tablename__ = "issues"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    test_run_id: Mapped[int] = mapped_column(ForeignKey("test_runs.id"))
    title: Mapped[str] = mapped_column(String(512))
    description: Mapped[str] = mapped_column(Text)
    severity: Mapped[str] = mapped_column(String(16))  # critical|high|medium|low|info
    category: Mapped[str] = mapped_column(String(64))  # broken-link|console-error|ux-bug|security|performance
    reproduction_steps: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    suggested_fix_code: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    screenshot_b64: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    url: Mapped[Optional[str]] = mapped_column(String(2048), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    test_run: Mapped["TestRun"] = relationship("TestRun", back_populates="issues")


# ─── Pydantic Schemas ─────────────────────────────────────────────────────────

class UserCreate(BaseModel):
    email: str
    password: str
    name: str


class UserResponse(BaseModel):
    id: int
    email: str
    name: str
    created_at: datetime

    class Config:
        from_attributes = True


class Token(BaseModel):
    access_token: str
    token_type: str
    user: UserResponse


class LoginRequest(BaseModel):
    email: str
    password: str


class ProjectCreate(BaseModel):
    name: str
    url: str
    description: Optional[str] = None


class ProjectResponse(BaseModel):
    id: int
    name: str
    url: str
    description: Optional[str]
    created_at: datetime
    webhook_secret: Optional[str]
    total_runs: int = 0
    last_score: Optional[float] = None

    class Config:
        from_attributes = True


class IssueResponse(BaseModel):
    id: int
    title: str
    description: str
    severity: str
    category: str
    reproduction_steps: Optional[str]
    suggested_fix_code: Optional[str] = None
    screenshot_b64: Optional[str]
    url: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class TestRunResponse(BaseModel):
    id: int
    url: str
    status: str
    scan_type: str
    score: Optional[float]
    summary: Optional[str]
    started_at: datetime
    completed_at: Optional[datetime]
    duration_seconds: Optional[float]
    issues: List[IssueResponse] = []

    class Config:
        from_attributes = True


class QuickScanRequest(BaseModel):
    url: str


class DeepScanRequest(BaseModel):
    url: str
    project_id: Optional[int] = None
    custom_scenario: Optional[str] = None
