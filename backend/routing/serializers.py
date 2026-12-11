from datetime import timedelta

from django.utils import timezone
from rest_framework import serializers

# Open-Meteo forecasts 16 days ahead; a week out leaves room for the 48-hour
# corridor and a long trip after it.
MAX_DAYS_AHEAD = 7


class PlaceSerializer(serializers.Serializer):
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)
    label = serializers.CharField(max_length=200, required=False, allow_blank=True)


class AwareDateTimeField(serializers.DateTimeField):
    def enforce_timezone(self, value):
        if timezone.is_naive(value):
            raise serializers.ValidationError(
                "Include a timezone, for example 2026-12-09T14:00:00Z."
            )
        return super().enforce_timezone(value)


class ScenarioSerializer(serializers.Serializer):
    """A what-if added to every forecast value, to test the rules on calm days."""

    wind_mph = serializers.FloatField(min_value=0, max_value=60, default=0)
    rain_in_hr = serializers.FloatField(min_value=0, max_value=2, default=0)
    snow_in_hr = serializers.FloatField(min_value=0, max_value=4, default=0)


class PlanRequestSerializer(serializers.Serializer):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_at = AwareDateTimeField()
    # 35,000 lb empty truck + 45,000 lb cargo = the 80,000 lb federal Interstate limit.
    load_lb = serializers.IntegerField(min_value=1, max_value=45_000)
    interval_mi = serializers.ChoiceField(choices=[10, 25, 50])
    scenario = ScenarioSerializer(required=False, allow_null=True)

    def validate_departure_at(self, value):
        now = timezone.now()
        if value < now - timedelta(minutes=5):
            raise serializers.ValidationError("Departure cannot be in the past.")
        if value > now + timedelta(days=MAX_DAYS_AHEAD):
            raise serializers.ValidationError(
                f"Departure must be within {MAX_DAYS_AHEAD} days, the reach of the forecast."
            )
        return value

    def validate(self, data):
        if (data["origin"]["lat"], data["origin"]["lon"]) == (
            data["destination"]["lat"],
            data["destination"]["lon"],
        ):
            raise serializers.ValidationError("Origin and destination must differ.")
        return data
