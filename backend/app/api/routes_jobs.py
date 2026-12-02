"""
ETL Jobs and Scheduler Execution API Router for DataFlow Studio.
Provides endpoints for job history, active jobs, manual triggers, and cancellations.
"""
from typing import Dict, Any, List, Optional
from fastapi import APIRouter, HTTPException, Query, Body, Response
from pydantic import BaseModel

from backend.app.database.meta_db import list_job_executions
from backend.app.services.scheduler_runner import BackgroundJobRunner
from backend.app.services.export_svc import ExportService

router = APIRouter(prefix="/jobs", tags=["ETL Jobs & Scheduling"])


class TriggerJobRequest(BaseModel):
    pipelineId: Optional[str] = None
    pipelineName: Optional[str] = "Manual Run"


@router.get("/history")
def get_job_history(limit: int = Query(50, ge=1, le=200)):
    return list_job_executions(limit=limit)


@router.get("/running")
def get_active_running_jobs():
    runner = BackgroundJobRunner.get_instance()
    return list(runner.running_jobs.values())


@router.post("/trigger")
def trigger_pipeline_job(req: TriggerJobRequest):
    runner = BackgroundJobRunner.get_instance()
    job_id = runner.trigger_now(pipeline_id=req.pipelineId, pipeline_name=req.pipelineName)
    return {"jobId": job_id, "message": "Job successfully queued and triggered in background."}


@router.post("/{job_id}/cancel")
def cancel_job_endpoint(job_id: str):
    runner = BackgroundJobRunner.get_instance()
    cancelled = runner.cancel_job(job_id)
    if not cancelled:
        raise HTTPException(status_code=404, detail="Active job not found or already completed.")
    return {"success": True, "jobId": job_id, "message": "Job cancelled."}


# --- Unified Export Endpoints ---

export_router = APIRouter(prefix="/export", tags=["Exports"])


class ExportRequest(BaseModel):
    title: Optional[str] = "DataFlow Studio Export"
    columns: Optional[List[str]] = None
    rows: List[Dict[str, Any]] = []
    metadata: Optional[Dict[str, Any]] = None
    kpis: Optional[List[Dict[str, Any]]] = None


@export_router.post("/csv")
def export_csv(req: ExportRequest):
    csv_bytes = ExportService.export_to_csv(rows=req.rows, columns=req.columns)
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="dataflow_export.csv"'}
    )


@export_router.post("/excel")
def export_excel(req: ExportRequest):
    xlsx_bytes = ExportService.export_to_excel(
        rows=req.rows,
        columns=req.columns,
        sheet_name="DataFlow_Data",
        title=req.title
    )
    return Response(
        content=xlsx_bytes,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": 'attachment; filename="dataflow_export.xlsx"'}
    )


@export_router.post("/pdf")
def export_pdf(req: ExportRequest):
    pdf_bytes = ExportService.export_to_pdf(
        title=req.title or "DataFlow Studio Analytics Report",
        metadata=req.metadata or {"Exported": "Manual Data Export"},
        kpis=req.kpis,
        rows=req.rows,
        columns=req.columns
    )
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="dataflow_report.pdf"'}
    )
