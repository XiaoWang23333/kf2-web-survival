extends CharacterBody3D
## 第一人称玩家：移动、视角、三把武器、hitscan/爆头、可见曳光、后坐力、护甲。

const WEAPONS := [
	{"id": "ak12", "name": "AK-12 ASSAULT RIFLE", "dmg": 26.0, "head": 2.5, "rate": 9.2,
		"auto": true, "mag": 30, "reserve": 210, "pellets": 1, "spread": 0.012,
		"range": 90.0, "reload": 2.05, "recoil": 0.052},
	{"id": "m870", "name": "M870 PUMP SHOTGUN", "dmg": 19.0, "head": 1.8, "rate": 1.15,
		"auto": false, "mag": 8, "reserve": 48, "pellets": 9, "spread": 0.075,
		"range": 34.0, "reload": 3.10, "recoil": 0.20},
	{"id": "kabar", "name": "KABAR COMBAT KNIFE", "dmg": 85.0, "head": 1.4, "rate": 1.9,
		"auto": false, "mag": 1, "reserve": 0, "pellets": 1, "spread": 0.0,
		"range": 2.6, "reload": 0.0, "recoil": 0.11},
]

var main: Node3D
var cam: Camera3D
var gun_root: Node3D
var flash_light: OmniLight3D
var torch: SpotLight3D
var yaw := 0.0
var pitch := 0.0
var hp := 100.0
var armor := 75.0
var cur := 0
var ammo: Array[int] = [30, 8, 1]
var reserve: Array[int] = [210, 48, 0]
var next_fire := 0.0
var reload_end := 0.0
var reloading := false
var firing := false
var pressed := false
var ads := false
var recoil_pitch := 0.0
var sway := Vector2.ZERO
var bob := 0.0
var tracers: Array = []
var gun_mats: Array[StandardMaterial3D] = []
var gun_models: Array[Node3D] = []
var muzzle_flash: MeshInstance3D
var flash_t := 0.0

const GUN_POS := Vector3(0.44, -0.38, -0.98)
const GUN_ADS := Vector3(0.0, -0.22, -0.74)
const GUN_YAW := 0.42

func setup(p_main: Node3D) -> void:
	main = p_main
	collision_layer = 2
	collision_mask = 1
	_build_camera()
	_build_gun()
	_switch_to(0)

func _mat(c: Color, rough := 0.55, metal := 0.7) -> StandardMaterial3D:
	var m := StandardMaterial3D.new()
	m.albedo_color = c
	m.roughness = rough
	m.metallic = metal
	return m

func _build_camera() -> void:
	var cs := CollisionShape3D.new()
	var cap := CapsuleShape3D.new()
	cap.radius = 0.42
	cap.height = 1.80
	cs.shape = cap
	cs.position.y = 0.90
	add_child(cs)
	cam = Camera3D.new()
	cam.position = Vector3(0, 1.62, 0)
	cam.fov = 76.0
	cam.near = 0.04
	cam.far = 320.0
	add_child(cam)
	flash_light = OmniLight3D.new()
	flash_light.light_color = Color(1.0, 0.72, 0.42)
	flash_light.light_energy = 0.0
	flash_light.omni_range = 6.0
	flash_light.position = Vector3(0.34, -0.20, -0.70)
	cam.add_child(flash_light)
	torch = SpotLight3D.new()
	torch.light_color = Color(0.82, 0.90, 1.0)
	torch.light_energy = 3.4
	torch.spot_range = 30.0
	torch.spot_angle = 33.0
	torch.light_energy = 4.2
	torch.position = Vector3(0, -0.06, 0)
	cam.add_child(torch)
	var fill := OmniLight3D.new()
	fill.light_color = Color(0.72, 0.80, 1.0)
	fill.light_energy = 0.80
	fill.omni_range = 3.2
	fill.position = Vector3(0.35, -0.15, 0.15)
	cam.add_child(fill)
	# 中距离冷补光：让 8~20m 的 Zed 在雨夜里仍然读得出轮廓
	var lift := OmniLight3D.new()
	lift.light_color = Color(0.66, 0.74, 0.92)
	lift.light_energy = 1.35
	lift.omni_range = 22.0
	lift.omni_attenuation = 1.6
	lift.position = Vector3(0, 0.4, -1.0)
	cam.add_child(lift)

func _g(parent: Node3D, mesh: Mesh, mat: Material, pos: Vector3,
		scl := Vector3.ONE, rot := Vector3.ZERO) -> MeshInstance3D:
	var mi := MeshInstance3D.new()
	mi.mesh = mesh
	mi.material_override = mat
	mi.position = pos
	mi.scale = scl
	mi.rotation = rot
	parent.add_child(mi)
	return mi

func _bm(size: Vector3) -> BoxMesh:
	var b := BoxMesh.new()
	b.size = size
	return b

func _cm(rt: float, rb: float, h: float) -> CylinderMesh:
	var c := CylinderMesh.new()
	c.top_radius = rt
	c.bottom_radius = rb
	c.height = h
	return c

func _build_gun() -> void:
	gun_root = Node3D.new()
	gun_root.position = GUN_POS
	gun_root.scale = Vector3.ONE * 0.74
	cam.add_child(gun_root)
	var dark := _mat(Color(0.20, 0.22, 0.24), 0.48, 0.85)
	var steel := _mat(Color(0.36, 0.39, 0.42), 0.34, 0.95)
	var wood := _mat(Color(0.42, 0.25, 0.14), 0.82, 0.05)
	var glove := _mat(Color(0.13, 0.14, 0.16), 0.92, 0.02)
	var brass := _mat(Color(0.62, 0.48, 0.22), 0.34, 0.85)
	gun_mats = [dark, steel, wood, glove, brass]
	var metal_tex: Texture2D = load("res://assets/metal_diff.jpg")
	steel.albedo_texture = metal_tex
	steel.uv1_scale = Vector3(0.3, 0.3, 0.3)

	# AK-12：机匣、导轨、长枪管、护木、弯弹匣、握把、枪托、准星、枪口制退器
	var ak := Node3D.new()
	gun_root.add_child(ak)
	gun_models.append(ak)
	_g(ak, _bm(Vector3(0.105, 0.125, 0.44)), dark, Vector3(0, 0, -0.10))
	_g(ak, _bm(Vector3(0.075, 0.022, 0.40)), steel, Vector3(0, 0.076, -0.12))
	_g(ak, _cm(0.019, 0.022, 0.50), steel, Vector3(0, 0.012, -0.52), Vector3.ONE, Vector3(PI / 2.0, 0, 0))
	_g(ak, _bm(Vector3(0.095, 0.085, 0.28)), wood, Vector3(0, 0.005, -0.38))
	for i in range(4):
		_g(ak, _bm(Vector3(0.10, 0.012, 0.018)), steel, Vector3(0, 0.052, -0.48 + i * 0.07))
	_g(ak, _bm(Vector3(0.070, 0.20, 0.11)), dark, Vector3(0, -0.16, -0.06),
		Vector3.ONE, Vector3(-0.22, 0, 0))
	_g(ak, _bm(Vector3(0.066, 0.17, 0.085)), dark, Vector3(0, -0.14, 0.10),
		Vector3.ONE, Vector3(0.30, 0, 0))
	_g(ak, _bm(Vector3(0.080, 0.095, 0.24)), wood, Vector3(0, -0.035, 0.25))
	_g(ak, _bm(Vector3(0.030, 0.045, 0.045)), steel, Vector3(0, 0.098, -0.34))
	_g(ak, _cm(0.030, 0.030, 0.055), steel, Vector3(0, 0.012, -0.79),
		Vector3.ONE, Vector3(PI / 2.0, 0, 0))
	# 握枪的手套，让视图模型不再是悬空的方块
	_g(ak, _bm(Vector3(0.10, 0.13, 0.14)), glove, Vector3(-0.015, -0.19, 0.13),
		Vector3.ONE, Vector3(0.30, 0, 0))
	_g(ak, _bm(Vector3(0.11, 0.10, 0.13)), glove, Vector3(0.01, -0.06, -0.40),
		Vector3.ONE, Vector3(0, 0, 0.25))

	# M870：粗泵动护木 + 双管观感
	var sg := Node3D.new()
	gun_root.add_child(sg)
	gun_models.append(sg)
	_g(sg, _bm(Vector3(0.12, 0.13, 0.40)), dark, Vector3(0, 0, -0.02))
	_g(sg, _cm(0.030, 0.030, 0.72), steel, Vector3(0, 0.035, -0.54),
		Vector3.ONE, Vector3(PI / 2.0, 0, 0))
	_g(sg, _cm(0.022, 0.022, 0.70), steel, Vector3(0, -0.035, -0.54),
		Vector3.ONE, Vector3(PI / 2.0, 0, 0))
	_g(sg, _bm(Vector3(0.13, 0.11, 0.26)), wood, Vector3(0, -0.02, -0.46))
	_g(sg, _bm(Vector3(0.085, 0.17, 0.09)), wood, Vector3(0, -0.14, 0.12),
		Vector3.ONE, Vector3(0.30, 0, 0))
	_g(sg, _bm(Vector3(0.090, 0.11, 0.26)), wood, Vector3(0, -0.04, 0.28))
	_g(sg, _bm(Vector3(0.10, 0.13, 0.14)), glove, Vector3(-0.01, -0.19, 0.14))
	_g(sg, _bm(Vector3(0.12, 0.10, 0.13)), glove, Vector3(0.01, -0.10, -0.46))

	# KABAR：刀身 + 护手 + 缠柄
	var kn := Node3D.new()
	gun_root.add_child(kn)
	gun_models.append(kn)
	_g(kn, _bm(Vector3(0.018, 0.10, 0.46)), steel, Vector3(0, 0, -0.42),
		Vector3.ONE, Vector3(0.16, 0, 0))
	_g(kn, _bm(Vector3(0.14, 0.028, 0.035)), brass, Vector3(0, 0, -0.18))
	_g(kn, _cm(0.035, 0.038, 0.24), dark, Vector3(0, 0, -0.02),
		Vector3.ONE, Vector3(PI / 2.0, 0, 0))
	_g(kn, _bm(Vector3(0.11, 0.13, 0.16)), glove, Vector3(0, -0.04, 0.03),
		Vector3.ONE, Vector3(0, 0, 0.22))

	muzzle_flash = MeshInstance3D.new()
	var fm := SphereMesh.new()
	fm.radius = 0.10
	fm.height = 0.20
	muzzle_flash.mesh = fm
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(1.0, 0.76, 0.34)
	fmat.emission_enabled = true
	fmat.emission = Color(1.0, 0.60, 0.20)
	fmat.emission_energy_multiplier = 5.0
	fmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	muzzle_flash.material_override = fmat
	muzzle_flash.position = Vector3(0.0, 0.02, -0.84)
	muzzle_flash.visible = false
	gun_root.add_child(muzzle_flash)

func _switch_to(i: int) -> void:
	cur = clampi(i, 0, WEAPONS.size() - 1)
	reloading = false
	var w: Dictionary = WEAPONS[cur]
	gun_root.position = GUN_POS
	gun_root.visible = true
	for j in range(gun_models.size()):
		gun_models[j].visible = (j == cur)
	var s := 0.74 if cur == 0 else (0.68 if cur == 1 else 0.62)
	gun_root.scale = Vector3(s, s, s)
	gun_root.rotation = Vector3(0, GUN_YAW if cur != 2 else -0.10, 0)
	main.update_weapon_hud(w["name"], ammo[cur], reserve[cur], cur)

func switch_weapon(i: int) -> void:
	if i == cur:
		return
	_switch_to(i)
	main.play_sfx("switch")

func cycle(dir: int) -> void:
	_switch_to((cur + dir + WEAPONS.size()) % WEAPONS.size())
	main.play_sfx("switch")

func _unhandled_input(event: InputEvent) -> void:
	if main.shot_mode or main.selftest_mode or not main.running:
		return
	if event is InputEventMouseMotion and Input.get_mouse_mode() == Input.MOUSE_MODE_CAPTURED:
		var mm := event as InputEventMouseMotion
		var s := 0.0021 * (0.62 if ads else 1.0)
		yaw -= mm.relative.x * s
		pitch = clampf(pitch - mm.relative.y * s, -1.42, 1.42)
		sway.x = clampf(sway.x - mm.relative.x * 0.00055, -0.045, 0.045)
		sway.y = clampf(sway.y + mm.relative.y * 0.00045, -0.040, 0.040)
	elif event is InputEventMouseButton:
		var mb := event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			firing = mb.pressed
			if mb.pressed:
				pressed = true
		elif mb.button_index == MOUSE_BUTTON_RIGHT:
			ads = mb.pressed
		elif mb.pressed and (mb.button_index == MOUSE_BUTTON_WHEEL_UP or mb.button_index == MOUSE_BUTTON_WHEEL_DOWN):
			cycle(1 if mb.button_index == MOUSE_BUTTON_WHEEL_DOWN else -1)
	elif event is InputEventKey and event.pressed and not event.echo:
		var k := event as InputEventKey
		if k.physical_keycode == KEY_R:
			start_reload()
		elif k.physical_keycode == KEY_1:
			switch_weapon(0)
		elif k.physical_keycode == KEY_2:
			switch_weapon(1)
		elif k.physical_keycode == KEY_3:
			switch_weapon(2)
		elif k.physical_keycode == KEY_F:
			torch.visible = not torch.visible
		elif k.physical_keycode == KEY_E:
			main.try_zed_time()

func start_reload() -> void:
	var w: Dictionary = WEAPONS[cur]
	if reloading or float(w["reload"]) <= 0.0 or ammo[cur] >= int(w["mag"]) or reserve[cur] <= 0:
		return
	reloading = true
	reload_end = main.t + float(w["reload"])
	main.play_sfx("reload")

func _finish_reload() -> void:
	var w: Dictionary = WEAPONS[cur]
	var need: int = int(w["mag"]) - ammo[cur]
	var take: int = mini(need, reserve[cur])
	ammo[cur] += take
	reserve[cur] -= take
	reloading = false
	main.update_weapon_hud(w["name"], ammo[cur], reserve[cur], cur)

func _physics_process(delta: float) -> void:
	if not main.running:
		return
	# gravity + movement
	if not is_on_floor():
		velocity.y -= 22.0 * delta
	else:
		velocity.y = -0.5
	var input := Vector2.ZERO
	if Input.is_key_pressed(KEY_W): input.y -= 1
	if Input.is_key_pressed(KEY_S): input.y += 1
	if Input.is_key_pressed(KEY_A): input.x -= 1
	if Input.is_key_pressed(KEY_D): input.x += 1
	input = input.normalized()
	var sprint := Input.is_key_pressed(KEY_SHIFT)
	var speed := (7.4 if sprint else 4.9) * (0.58 if ads else 1.0)
	var basis_y := yaw
	var fwd := Vector3(-sin(basis_y), 0, -cos(basis_y))
	var right := Vector3(cos(basis_y), 0, -sin(basis_y))
	var wish := fwd * (-input.y) + right * input.x
	velocity.x = wish.x * speed
	velocity.z = wish.z * speed
	if Input.is_key_pressed(KEY_SPACE) and is_on_floor():
		velocity.y = 7.6
	move_and_slide()
	bob += delta * (10.0 if wish.length() > 0.1 else 2.0)

	rotation.y = yaw
	cam.rotation.x = pitch + recoil_pitch
	recoil_pitch = lerpf(recoil_pitch, 0.0, clampf(delta * 9.0, 0.0, 1.0))
	sway = sway.lerp(Vector2.ZERO, clampf(delta * 7.0, 0.0, 1.0))
	var ads_k := 1.0 if ads else 0.0
	gun_root.position = Vector3(lerpf(GUN_POS.x, GUN_ADS.x, ads_k) + sway.x + sin(bob) * 0.006,
		lerpf(GUN_POS.y, GUN_ADS.y, ads_k) + sway.y + cos(bob * 2.0) * 0.005,
		lerpf(GUN_POS.z, GUN_ADS.z, ads_k))
	var rest_yaw := GUN_YAW if cur != 2 else -0.10
	gun_root.rotation.y = lerpf(rest_yaw, 0.0, ads_k)
	cam.fov = lerpf(cam.fov, 62.0 if ads else (82.0 if sprint else 76.0), clampf(delta * 8.0, 0.0, 1.0))
	flash_light.light_energy = maxf(0.0, flash_light.light_energy - delta * 90.0)
	flash_t = maxf(0.0, flash_t - delta)
	if muzzle_flash != null:
		muzzle_flash.visible = flash_t > 0.0
		if muzzle_flash.visible:
			muzzle_flash.scale = Vector3.ONE * (0.7 + flash_t * 12.0)

	if reloading and main.t >= reload_end:
		_finish_reload()
	var w: Dictionary = WEAPONS[cur]
	if firing and not reloading and main.t >= next_fire:
		if bool(w["auto"]) or pressed:
			fire()
		pressed = false
	_update_tracers(delta)

func _ray(from: Vector3, to: Vector3) -> Dictionary:
	var q := PhysicsRayQueryParameters3D.create(from, to, 12)
	q.collide_with_bodies = true
	q.collide_with_areas = true
	return get_world_3d().direct_space_state.intersect_ray(q)

func fire() -> void:
	var w: Dictionary = WEAPONS[cur]
	if int(w["reload"]) > 0 and ammo[cur] <= 0:
		start_reload()
		return
	next_fire = main.t + 1.0 / float(w["rate"])
	if int(w["reload"]) > 0:
		ammo[cur] -= 1
	var rec := float(w["recoil"])
	recoil_pitch = clampf(recoil_pitch + rec * 0.13, 0.0, 0.32)
	pitch = clampf(pitch + rec * 0.10, -1.42, 1.42)
	flash_light.light_energy = 5.5
	flash_t = 0.045
	main.play_sfx("shot" if w["id"] != "m870" else "shotgun")
	main.update_weapon_hud(w["name"], ammo[cur], reserve[cur], cur)
	main.crosshair_kick()

	var origin := cam.global_position
	var fwd := -cam.global_transform.basis.z
	var muzzle_world := cam.global_transform * Vector3(0.26, -0.26, -1.45)
	var pellets: int = int(w["pellets"])
	var spread: float = float(w["spread"]) * (0.42 if ads else 1.0)
	var range_m: float = float(w["range"])
	var any_head := false
	var any_hit := false
	for i in range(pellets):
		var dir := fwd
		if spread > 0.0:
			dir = (fwd + cam.global_transform.basis.x * randf_range(-spread, spread)
				+ cam.global_transform.basis.y * randf_range(-spread, spread)).normalized()
		var res := _ray(origin, origin + dir * range_m)
		var end := origin + dir * minf(range_m, 34.0)
		var part := "body"
		var zed: Object = null
		if res.has("collider"):
			var col: Object = res["collider"]
			end = res["position"]
			if col is Area3D:
				part = "head"
				zed = (col as Area3D).get_parent()
			elif col is CharacterBody3D and col.has_method("hit"):
				zed = col
		# point-blank fallback: the camera may be inside the zed's collision body
		if zed == null:
			var pb: Variant = main.point_blank_zed(origin, fwd)
			if pb != null:
				zed = pb["zed"]
				end = pb["point"]
		if i < 3:
			_add_tracer(muzzle_world, end)
		if zed != null and zed.has_method("hit"):
			var head := part == "head"
			var dmg: float = float(w["dmg"]) * float(w["head"] if head else 1.0) * main.zt_damage_mul()
			any_hit = true
			if head:
				any_head = true
			(zed as Object).call("hit", dmg, head, end)
	if any_hit:
		main.on_hit(any_head)

func _add_tracer(from: Vector3, to: Vector3) -> void:
	var d := to - from
	if d.length() < 0.05:
		return
	var mi := MeshInstance3D.new()
	var cyl := CylinderMesh.new()
	cyl.top_radius = 0.0
	cyl.bottom_radius = 0.019
	cyl.height = 1.0
	mi.mesh = cyl
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1.0, 0.80, 0.42)
	m.emission_enabled = true
	m.emission = Color(1.0, 0.72, 0.30)
	m.emission_energy_multiplier = 3.0
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	get_tree().current_scene.add_child(mi)
	mi.global_position = (from + to) * 0.5
	mi.scale = Vector3(1, d.length(), 1)
	mi.look_at(to, Vector3.UP)
	mi.rotate_x(PI / 2.0)
	tracers.append({"mi": mi, "life": 0.075})

func _update_tracers(delta: float) -> void:
	for i in range(tracers.size() - 1, -1, -1):
		var t: Dictionary = tracers[i]
		t["life"] = float(t["life"]) - delta
		if float(t["life"]) <= 0.0:
			(t["mi"] as MeshInstance3D).queue_free()
			tracers.remove_at(i)

func hurt(amount: float, from: Vector3) -> void:
	var left := amount
	if armor > 0.0:
		var soak := minf(armor, left * 0.65)
		armor -= soak
		left -= soak
	hp = maxf(0.0, hp - left)
	main.on_player_hurt(from)
	if hp <= 0.0:
		main.game_over()

func heal(v: float) -> void:
	hp = minf(100.0, hp + v)

func refill() -> void:
	hp = 100.0
	armor = 75.0
	for i in range(WEAPONS.size()):
		ammo[i] = int(WEAPONS[i]["mag"])
		reserve[i] = int(WEAPONS[i]["reserve"])
	main.update_weapon_hud(WEAPONS[cur]["name"], ammo[cur], reserve[cur], cur)
