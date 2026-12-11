import logging

from rest_framework.decorators import api_view, throttle_classes
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .providers import ProviderError
from .serializers import PlanRequestSerializer
from .services import find_places, plan_trip

logger = logging.getLogger(__name__)


class PlanThrottle(AnonRateThrottle):
    # An uncached long plan asks Open-Meteo for ~400 locations; its free limit is ~600 a minute.
    rate = "20/min"

    def get_ident(self, request: Request) -> str:
        # Render sits behind Cloudflare, which sets the real visitor IP here; X-Forwarded-For
        # is only appended to, so a client could spoof it.
        return request.META.get("HTTP_TRUE_CLIENT_IP") or super().get_ident(request)


class PlacesThrottle(PlanThrottle):
    # Its own scope, so searching while typing does not use up the plan limit.
    scope = "places"
    rate = "60/min"


@api_view(["GET"])
def health(request: Request) -> Response:
    return Response({"status": "ok"})


@api_view(["POST"])
@throttle_classes([PlanThrottle])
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
            scenario=data.get("scenario"),
        )
    except ProviderError as error:
        logger.warning("Plan failed upstream: %s", error)
        return Response({"detail": str(error)}, status=502)
    return Response(result)


@api_view(["GET"])
@throttle_classes([PlacesThrottle])
def places(request: Request) -> Response:
    query = request.query_params.get("q", "").strip()
    if not 3 <= len(query) <= 100:
        return Response({"detail": "Type 3 to 100 characters."}, status=400)
    try:
        return Response(find_places(query))
    except ProviderError as error:
        logger.warning("Place search failed upstream: %s", error)
        return Response({"detail": str(error)}, status=502)
