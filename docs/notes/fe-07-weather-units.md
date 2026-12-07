# FE-07 note: weather field metadata

Backend now returns units on dataset mappings from `GET /api/datasets/:id`.

Each `mappings[]` item can include:

- `sourceField` (standard name, e.g. `temperature`)
- `storageField` (`field1`..`field8`)
- `sourceDataType`
- `displayName` (UI label)
- `unit` (e.g. `"°C"`, `"%"`, `"hPa"`, `"km/h"`, or `null`)

Frontend should use `displayName` + `unit` for labels.
Do not infer units from stream names.

## Weather dataset 1 — MQTT Avalon (`weather-live`)

| storageField | sourceField | displayName | unit |
|---|---|---|---|
| field1 | temperature | Temperature | °C |
| field2 | humidity | Humidity | % |
| field3 | pressure | Pressure | hPa |
| field4 | wind_speed | Wind speed | km/h |

## Weather dataset 2 — ThingSpeak channel 12397 (`thingspeak-live`)

| storageField | sourceField | displayName | unit |
|---|---|---|---|
| field3 | humidity | Humidity | % |
| field4 | temperature | Temperature | °C |
| field6 | pressure | Pressure | hPa |

Note: ThingSpeak pressure is stored after conversion to hPa.
