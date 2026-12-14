from fastapi import APIRouter, HTTPException

from app.config import settings

router = APIRouter(prefix="/api")


def unavailable(enabled: bool):
    if not enabled:
        raise HTTPException(501, "Feature disabled")
    raise HTTPException(501, "Provider not implemented")


@router.post("/shipping/create_label")
@router.post("/shipping/cancel_label")
@router.post("/shipping/get_label_status")
def shipping():
    unavailable(settings.FEATURE_SHIPPING_LABEL)


@router.post("/invoice/issue_invoice")
@router.post("/invoice/cancel_invoice")
@router.post("/invoice/get_invoice_status")
def invoice():
    unavailable(settings.FEATURE_INVOICE)


@router.post("/tax/calc_tax")
@router.post("/tax/submit_tax_return")
def tax():
    unavailable(settings.FEATURE_TAX)
