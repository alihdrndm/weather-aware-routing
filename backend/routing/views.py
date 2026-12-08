import logging

from rest_framework.decorators import api_view
from rest_framework.request import Request
from rest_framework.response import Response

from .providers import ProviderError
from .serializers import PlanRequestSerializer
from .services import plan_trip

logger = logging.getLogger(__name__)


@api_view(["GET"])
def health(request: Request) -> Response:
    return Response({"status": "ok"})


@api_view(["POST"])
def plan(request: Request) -> Response:
    serializer = PlanRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {"detail": "Check the trip details.", "errors": serializer.errors}, status=400
        )
    data = serializer.validated_data
    try:
        result = plan_trip(
            origin=(data["origin"]["lat"], data["origin"]["lon"]),
            destination=(data["destination"]["lat"], data["destination"]["lon"]),
            departure=data["departure_at"],
            load_lb=data["load_lb"],
            interval_mi=data["interval_mi"],
        )
    except ProviderError as error:
        logger.warning("Plan failed upstream: %s", error)
        return Response({"detail": str(error)}, status=502)
    return Response(result)
