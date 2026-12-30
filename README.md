# ride-ui: Pages for ride-api

**[Example](https://sornisith.github.io/example/ride-ui)**

Three pages for `ride-api`: book a ride on the map, work as a driver, and approve drivers. The map library is inside the module.

![A driver is coming](screenshot.png)

## Configuration

```go
rideapi.Config{UI: rideui.New(rideui.Config{Prefix: "/ride", Live: "/api/live"})}
```

### Config

| Field | Type | Default |
| --- | --- | --- |
| `Prefix` | `string` | `"/ride"` |
| `Title` | `string` | `"Ride"` |
| `Theme` | `string` | `"auto"`, `"light"`, `"dark"` |
| `Scale` | `float64` | `1` |
| `CSS` | `string` | none |
| `Lang` | `string` | `"en"` |
| `Texts` | `map[string]string` | English |
| `Live` | `string` | none = asks again every 4 seconds |
| `LoginURL` | `string` | sign-in page of `auth-api` |
| `MapStyle` | `string` | OpenFreeMap `liberty` |
| `Lat, Lng` | `float64` | `11.5564, 104.9282` |

## Custom

```go
rideui.Config{
	CSS:   ":root{--primary:#0a7;--on-primary:#fff}",
	Texts: map[string]string{"Where from?": "មកពីណា?", "Where to?": "ទៅណា?"}, // all texts: web/page.html, web/ride.js
}
```

## Theme

Colors, font, gap, corners, borders and shadows come from [theme-ui](https://github.com/SORNISITH/theme-ui). Without it: the default look, light or dark.

```go
themeui.New(themeui.Config{Router: router, Theme: themeui.Nord}).Init() // all UI modules
rideui.Config{CSS: themeui.Dracula.CSS()}   // only this one
```

## API

- `rideui.New(config Config) *Module`
- `(m *Module) Mount(router gin.IRouter, api, login string) error`: called by `ride-api`

## Endpoints

| Method | Path | Returns |
| --- | --- | --- |
| `GET` | `/ride` | page for riders |
| `GET` | `/ride/driver` | page for drivers |
| `GET` | `/ride/admin` | list of drivers, needs `rideapi.Config{Admin}` |
| `GET` | `/ride/web/:file` | scripts and styles |

## Limits

- The position of the phone needs HTTPS, or `localhost`.
- Drivers keep the page open: a browser stops sending the position in the background.
- Riders choose places on the map, there is no search for addresses.
- The map comes from https://openfreemap.org: free, also for companies, without a guarantee. For many users run your own map server and set `MapStyle`.
- Code of others: [THIRD_PARTY.md](THIRD_PARTY.md).
