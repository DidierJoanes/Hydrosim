from datetime import datetime

from pydantic import BaseModel, ConfigDict

from app.models.enums import GraviteAlerteEnum


class AlerteResponseSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    barrage_id: int
    gravite: GraviteAlerteEnum
    message: str
    acquittee: bool
    horodatage: datetime