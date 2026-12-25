const S = JSON.parse(document.getElementById("settings").textContent)
const $ = (id) => document.getElementById(id)
const all = (q) => document.querySelectorAll(q)
const t = (text) => S.texts[text] || text
for (const e of all("[data-t]")) e.textContent = t(e.textContent)

const fail = (message) => { $("error").textContent = message ? t(message) : "" }

async function api(method, path, body) {
  let r
  try {
    r = await fetch(S.api + path, { method, headers: { "Content-Type": "application/json", Accept: "application/json" }, body: body && JSON.stringify(body) })
  } catch {
    throw new Error("No connection, try again.")
  }
  if (r.status == 204) return null
  const data = await r.json().catch(() => ({}))
  if (r.status == 401) throw Object.assign(new Error("Please sign in."), { login: true })
  if (!r.ok) throw Object.assign(new Error(data.error || "Something went wrong, try again."), { status: r.status })
  return data
}

// press: one click, one request; errors go to the page.
const press = (e, fn) => e && e.addEventListener(e.tagName == "FORM" ? "submit" : "click", async (event) => {
  event.preventDefault()
  const button = e.tagName == "FORM" ? e.querySelector(".main") : e
  if (button.disabled) return
  button.disabled = true
  fail()
  try { await fn() } catch (error) { fail(error.message); if (error.login) show("login") }
  button.disabled = false
})

if (S.mode == "admin") {
  const load = async () => {
    const drivers = await api("GET", "/admin/drivers")
    $("empty").hidden = drivers.length > 0
    $("drivers").replaceChildren(...drivers.map((d) => {
      const li = document.createElement("li"), text = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span"), button = document.createElement("button")
      b.textContent = d.name
      s.textContent = [d.phone, d.vehicle, d.plate, d.ratings ? t("Stars") + " " + (d.stars_sum / d.ratings).toFixed(1) : ""].filter(Boolean).join(", ")
      button.textContent = t(d.approved ? "Stop this driver" : "Approve")
      if (!d.approved) button.className = "main"
      button.style.flex = "none"
      press(button, async () => { await api("PUT", "/admin/drivers/" + encodeURIComponent(d.id), { approved: !d.approved }); await load() })
      text.append(b, s)
      li.append(text, button)
      return li
    }))
  }
  load().catch((error) => fail(error.message))
} else page()

function show(view) {
  for (const e of all("[data-view]")) e.hidden = e.dataset.view != view
  if ($("pin")) $("pin").hidden = view != "from" && view != "to"
}

async function page() {
  let now = null, view = "", map = null, offset = 0
  const markers = {}, trip = {}, ended = "ride-ended"
  const store = { get: (k) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k) } catch {} } }

  const wide = matchMedia("(min-width: 760px)")
  const space = () => wide.matches ? { left: 430, right: 40, top: 50, bottom: 40 } : { left: 45, right: 45, top: 60, bottom: Math.min(document.querySelector(".sheet").offsetHeight + 30, innerHeight * .7) }
  const go = (name) => {
    if (view == name) return
    view = name
    show(name)
    document.documentElement.style.setProperty("--sheet", document.querySelector(".sheet").offsetHeight + "px")
    if (map) map.setPadding(name == "from" || name == "to" ? (wide.matches ? { left: 420, right: 0, top: 0, bottom: 0 } : { left: 0, right: 0, top: 0, bottom: document.querySelector(".sheet").offsetHeight }) : { left: 0, right: 0, top: 0, bottom: 0 })
  }
  const money = (n) => now.currency == "KHR" ? n.toLocaleString() + " ៛" : (n / 100).toLocaleString(undefined, { style: "currency", currency: now.currency })
  const km = (m) => (m / 1000).toFixed(1) + " km"
  const setPrice = (text) => { for (const e of all(".price")) e.textContent = text }
  const places = (r) => { for (const e of all(".places")) e.textContent = (r.from_text || t("Pin on the map")) + " → " + (r.to_text || t("Pin on the map")) }

  try {
    const gl = await import("./maplibre-gl.mjs")
    map = new gl.Map({ container: "map", style: S.style, center: [S.lng, S.lat], zoom: 14, attributionControl: false })
    map.addControl(new gl.AttributionControl({ compact: true }), "top-right")
    map.mark = (name, p, kind) => {
      if (!p) { markers[name]?.remove(); delete markers[name]; return }
      if (!markers[name]) {
        const e = document.createElement("div")
        e.className = kind
        markers[name] = new gl.Marker({ element: e }).setLngLat([p.lng, p.lat]).addTo(map)
      } else markers[name].setLngLat([p.lng, p.lat])
    }
    map.fit = (points) => {
      const box = new gl.LngLatBounds()
      for (const p of points) box.extend([p.lng, p.lat])
      map.fitBounds(box, { padding: space(), maxZoom: 16, duration: 600 })
    }
    map.line = (line) => {
      const draw = () => {
        const data = { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: line || [] } }
        const guess = line?.length == 2 ? [1, 2] : null // a straight line is not the road
        if (map.getSource("way")) { map.setPaintProperty("way", "line-dasharray", guess); return map.getSource("way").setData(data) }
        map.addSource("way", { type: "geojson", data })
        map.addLayer({ id: "way", type: "line", source: "way", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#1c2440", "line-width": 5, ...(guess && { "line-dasharray": guess }) } })
      }
      map.isStyleLoaded() || map.getSource("way") ? draw() : map.once("load", draw)
    }
    map.on("error", (e) => console.warn("map:", e.error?.message))
  } catch (error) {
    console.error(error)
    fail("The map does not load on this phone.")
  }

  const from = (r) => ({ lat: r.from_lat, lng: r.from_lng }), to = (r) => ({ lat: r.to_lat, lng: r.to_lng })
  let drawn = ""
  const draw = (r, car) => {
    if (!map) return
    map.mark("from", r && from(r), "dot")
    map.mark("to", r && to(r), "dot to")
    map.mark("car", car, "car")
    const key = r ? r.id + r.status + !!car : ""
    if (key == drawn) return
    drawn = key
    if (r) map.fit(r.status == "riding" ? [car || from(r), to(r)] : [from(r), car || to(r)])
  }
  const where = () => new Promise((ok, no) => navigator.geolocation ? navigator.geolocation.getCurrentPosition((p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude }), () => no(new Error("The phone does not tell its position. Allow it in the browser, or move the map.")), { enableHighAccuracy: true, timeout: 10000 }) : no(new Error("The phone does not tell its position. Allow it in the browser, or move the map.")))

  // ---- rider ----
  const labels = { accepted: "Your driver is coming", arrived: "Your driver is here", riding: "On the way" }
  async function rider() {
    const r = now.ride
    if (r) {
      store.set(ended, r.id)
      setPrice(money(r.price))
      // The sheet first: opening it stops a moving map.
      if (r.status == "searching") { go("searching"); return draw(r, null) }
      $("status").textContent = t(labels[r.status])
      $("plate").textContent = r.plate
      $("driver").textContent = r.driver_name
      for (const e of all(".call")) e.href = "tel:" + r.driver_phone.replace(/[^+\d]/g, "")
      for (const e of all("[data-view=ride] .cancel")) e.hidden = r.status == "riding"
      go("ride")
      return draw(r, now.position)
    }
    const last = store.get(ended)
    if (last && view != "rate") {
      const old = await api("GET", "/" + last).catch(() => null)
      if (old?.status == "done" && !old.stars) { draw(null); map?.line(); setPrice(money(old.price)); return go("rate") }
      store.set(ended)
      if (old?.status == "no_driver") fail("No driver is free now. Try again in a few minutes.")
      if (old?.status == "cancelled" && old.cancelled_by != "rider") fail("The ride was cancelled.")
    }
    if (!["from", "to", "book", "rate"].includes(view)) { draw(null); map?.line(); go("from") }
  }
  const center = () => { if (!map) throw new Error("The map does not load on this phone."); const c = map.getCenter(); return { lat: c.lat, lng: c.lng } }
  if (S.mode == "rider") {
    $("name").value = store.get("ride-name") || ""
    $("phone").value = store.get("ride-phone") || ""
    press($("here"), async () => { const p = await where(); map?.easeTo({ center: [p.lng, p.lat], zoom: 16 }) })
    press($("set_from"), async () => { trip.from = center(); map.mark("from", trip.from, "dot"); go("to") })
    press($("set_to"), async () => { trip.to = center(); await plan() })
    for (const e of all(".back")) press(e, async () => {
      map?.line()
      map?.mark("to")
      if (view == "to") map?.mark("from")
      go(view == "to" ? "from" : "to")
    })
    async function plan() {
      trip.plan = await api("POST", "/plan", { from: trip.from, to: trip.to })
      map.mark("to", trip.to, "dot to")
      const { route, prices } = trip.plan, before = document.querySelector("[name=vehicle]:checked")?.value
      $("trip").textContent = km(route.meters) + ", " + Math.max(1, Math.round(route.seconds / 60)) + " min"
      $("vehicles").replaceChildren($("vehicles").firstElementChild, ...now.vehicles.map((v, i) => {
        const label = document.createElement("label"), input = document.createElement("input"), b = document.createElement("b"), small = document.createElement("small"), price = document.createElement("strong")
        Object.assign(input, { type: "radio", name: "vehicle", value: v.id, required: true, checked: before ? before == v.id : i == 0 })
        input.onchange = label_
        b.textContent = t(v.name)
        small.textContent = v.seats + " " + t(v.seats == 1 ? "seat" : "seats")
        b.append(small)
        price.textContent = money(prices[v.id])
        label.append(input, b, price)
        return label
      }))
      label_()
      go("book")
      map.line(route.line)
      map.fit(route.line.length > 1 ? route.line.map(([lng, lat]) => ({ lng, lat })) : [trip.from, trip.to])
    }
    function label_() { const v = document.querySelector("[name=vehicle]:checked").value; $("book").textContent = t("Book for") + " " + money(trip.plan.prices[v]) }
    press(document.querySelector("[data-view=book]"), async () => {
      const vehicle = document.querySelector("[name=vehicle]:checked").value
      store.set("ride-name", $("name").value)
      store.set("ride-phone", $("phone").value)
      try {
        await api("POST", "", { rider_name: $("name").value, rider_phone: $("phone").value, note: $("note").value, vehicle, price: trip.plan.prices[vehicle],
          from_lat: trip.from.lat, from_lng: trip.from.lng, from_text: $("from_text").value, to_lat: trip.to.lat, to_lng: trip.to.lng, to_text: $("to_text").value })
      } catch (error) { if (error.status == 409) await plan(); throw error }
      await load()
    })
    press(document.querySelector("[data-view=rate]"), async () => {
      await api("POST", "/" + store.get(ended) + "/rate", { stars: +document.querySelector("[name=stars]:checked").value, note: $("stars_note").value })
      store.set(ended); go("from")
    })
    press($("skip"), async () => { store.set(ended); go("from") })
  }

  // ---- driver ----
  let watch = null, sentAt = 0, lock = null, editing = false
  const send = (p) => { if (Date.now() - sentAt < 3000) return; sentAt = Date.now(); api("PUT", "/driver/position", p).catch(() => {}); map?.mark("car", p, "car") }
  function follow(on) {
    if (on && watch === null && navigator.geolocation) {
      watch = navigator.geolocation.watchPosition((p) => send({ lat: p.coords.latitude, lng: p.coords.longitude }), () => fail("The phone does not tell its position. Allow it in the browser."), { enableHighAccuracy: true, maximumAge: 2000 })
      navigator.wakeLock?.request("screen").then((l) => { lock = l }, () => {})
    }
    if (!on && watch !== null) { navigator.geolocation.clearWatch(watch); watch = null; lock?.release(); lock = null }
  }
  const steps = { accepted: ["Drive to the rider", "I am here", "arrive"], arrived: ["Wait for the rider", "Start the trip", "start"], riding: ["Drive to the goal", "Trip finished", "finish"] }
  function driver() {
    const d = now.driver, r = now.job
    follow(d && (d.online || r))
    if (r) {
      setPrice(money(r.price) + (r.note ? " (" + r.note + ")" : ""))
      places(r)
      const car = d.seen_at ? d : null
      if (r.status == "searching") {
        $("offer_trip").textContent = km(r.meters) + (d.seen_at ? ", " + t("the rider is") + " " + km(far(d, from(r))) + " " + t("away") : "")
        go("offer")
        draw(r, car)
        const left = r.offer_until - now.now - 300, bar = $("time")
        if (bar.dataset.ride != r.id + r.offer_until) {
          bar.dataset.ride = r.id + r.offer_until
          bar.animate([{ transform: "scaleX(1)" }, { transform: "scaleX(0)" }], { duration: Math.max(left, 1), fill: "forwards" })
          navigator.vibrate?.([300, 100, 300])
          setTimeout(load, Math.max(left, 0) + 600)
        }
        return
      }
      const [title, button] = steps[r.status], goal = r.status == "riding" ? to(r) : from(r)
      $("status").textContent = t(title)
      $("next").textContent = t(button)
      $("rider").textContent = r.rider_name
      for (const e of all(".call")) e.href = "tel:" + r.rider_phone.replace(/[^+\d]/g, "")
      $("navigate").href = "https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=" + goal.lat + "," + goal.lng
      for (const e of all(".cancel")) e.hidden = r.status == "riding"
      go("job")
      return draw(r, car)
    }
    draw(null, d?.online && d.seen_at ? d : null)
    if (!d || editing) return go("signup")
    if (!d.approved) return go("waiting")
    $("stars").textContent = d.ratings ? t("Your stars") + ": " + (d.stars_sum / d.ratings).toFixed(1) + " (" + d.ratings + ")" : ""
    go(d.online ? "online" : "offline")
  }
  const far = (a, b) => 111320 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * Math.cos(a.lat * Math.PI / 180))
  if (S.mode == "driver") {
    press(document.querySelector("[data-view=signup]"), async () => {
      await api("PUT", "/driver", { name: $("name").value, phone: $("phone").value, vehicle: $("vehicle").value, plate: $("plate_in").value })
      editing = false
      await load()
    })
    for (const e of all(".edit")) press(e, async () => {
      const d = now.driver
      $("name").value = d.name; $("phone").value = d.phone; $("vehicle").value = d.vehicle; $("plate_in").value = d.plate
      editing = true
      driver()
    })
    press($("online"), async () => { const p = await where(); await api("PUT", "/driver/online", { online: true }); sentAt = 0; send(p); map?.easeTo({ center: [p.lng, p.lat], zoom: 15 }); await load() })
    press($("offline"), async () => { await api("PUT", "/driver/online", { online: false }); await load() })
    press($("next"), async () => { try { await api("POST", "/" + now.job.id + "/" + steps[now.job.status][2]) } finally { await load() } })
    for (const e of all("[data-step]")) press(e, async () => { try { await api("POST", "/" + now.job.id + "/" + e.dataset.step) } finally { await load() } })
    document.addEventListener("visibilitychange", () => { if (!document.hidden && watch !== null) navigator.wakeLock?.request("screen").then((l) => { lock = l }, () => {}) })
  }
  for (const e of all(".cancel")) press(e, async () => {
    if (!confirm(t("Really cancel?"))) return
    const r = S.mode == "rider" ? now.ride : now.job
    await api("POST", "/" + r.id + "/cancel", { reason: "" })
    if (S.mode == "rider") store.set(ended)
    await load()
  })

  // ---- both ----
  let loading = false, again = false
  async function load() {
    if (loading) { again = true; return }
    loading = true
    try {
      do {
        again = false
        now = await api("GET", "/now")
        if ($("vehicle") && !$("vehicle").length) $("vehicle").append(...now.vehicles.map((v) => new Option(t(v.name), v.id)))
        S.mode == "rider" ? await rider() : driver()
      } while (again)
    } catch (error) {
      if (error.login) { $("login").href = S.login; go("login") } else fail(error.message)
    }
    loading = false
  }
  await load()
  if (view == "login") return
  let live = null
  const listen = () => {
    live = new EventSource(S.live + "?topic=user:me")
    live.addEventListener("ready", load)
    live.addEventListener("ride", load)
    live.addEventListener("position", (e) => { const p = JSON.parse(e.data); if (S.mode == "rider" && now?.ride) { now.position = p; draw(now.ride, p) } })
  }
  if (S.live) {
    listen()
    // A page that the browser keeps for "Back" must not hold one of its 6 connections.
    addEventListener("pagehide", () => live.close())
    addEventListener("pageshow", (e) => { if (e.persisted) listen() })
  }
  // Also without live events, or when one is lost.
  let last = Date.now()
  setInterval(() => { if (document.hidden && S.mode == "rider") return; if (Date.now() - last > (live?.readyState == 1 ? 20000 : 4000)) { last = Date.now(); load() } }, 1000)
  document.addEventListener("visibilitychange", () => { if (!document.hidden) load() })
}
