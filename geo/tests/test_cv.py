import voluptuous as vol
import pytest

from igor_geo import cv


def test_cv_like_home_assistant():
    assert cv.string(12) == "12" and cv.boolean("oui" == "oui") is True and cv.boolean("off") is False
    assert cv.ensure_list("a") == ["a"] and cv.ensure_list(None) == []
    assert cv.entity_id("Light.Salon") == "light.salon"
    assert cv.datetime("2026-12-03T08:00:00").hour == 8
    for bad in (lambda: cv.string(None), lambda: cv.boolean("peut-être"), lambda: cv.entity_id("pas un id")):
        with pytest.raises(vol.Invalid):
            bad()
