extends CharacterBody3D
## 第一人称玩家：移动、视角、三把武器、hitscan/爆头、可见曳光、后坐力、护甲。

## 三把武器与视图模型一一对应，均为 Poly Haven CC0 1k PBR glTF
const WEAPONS := [
	{"id": "rifle", "name": "SERVICE RIFLE 7-62", "model": "bolt_action_rifle_7_62",
		"dmg": 32.0, "head": 2.6, "rate": 6.4,
		"auto": true, "mag": 20, "reserve": 180, "pellets": 1, "spread": 0.010,
		"range": 100.0, "reload": 2.25, "recoil": 0.055, "voice": "shot"},
	{"id": "pistol", "name": "SERVICE PISTOL", "model": "service_pistol",
		"dmg": 27.0, "head": 2.2, "rate": 4.6,
		"auto": false, "mag": 15, "reserve": 120, "pellets": 1, "spread": 0.014,
		"range": 60.0, "reload": 1.75, "recoil": 0.095, "voice": "shot"},
	{"id": "machete", "name": "MACHETE", "model": "machete",
		"dmg": 95.0, "head": 1.4, "rate": 1.9,
		"auto": false, "mag": 1, "reserve": 0, "pellets": 1, "spread": 0.0,
		"range": 2.8, "reload": 0.0, "recoil": 0.11, "voice": "shot"},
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
var ammo: Array[int] = [20, 15, 1]
var reserve: Array[int] = [180, 120, 0]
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

const GUN_POS := Vector3(0.38, -0.33, -0.88)
const GUN_ADS := Vector3(0.0, -0.22, -0.74)
const GUN_YAW := 0.34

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
	# 三把 Poly Haven CC0 glTF 自带 albedo/normal/ARM 贴图；只做视图模型的朝向与缩放
	for w in WEAPONS:
		var holder := Node3D.new()
		gun_root.add_child(holder)
		gun_models.append(holder)
		var id: String = w["model"]
		var ps: PackedScene = load("res://assets/models/%s/%s.gltf" % [id, id])
		if ps == null:
			continue
		var n := ps.instantiate() as Node3D
		holder.add_child(n)
		match id:
			"bolt_action_rifle_7_62":   # 原模型沿 +X，转到 -Z 成为第一人称长枪
				n.rotation = Vector3(0, PI / 2.0, 0.06)
				n.position = Vector3(-0.04, -0.02, 0.24)
				n.scale = Vector3(0.44, 0.95, 0.95)
			"service_pistol":
				n.rotation = Vector3(0, PI / 2.0, 0.04)
				n.position = Vector3(-0.04, -0.10, 0.20)
				n.scale = Vector3.ONE * 2.5
			"machete":                  # 原模型沿 +Y，压成斜向前上的砍刀
				n.rotation = Vector3(-1.12, 0.0, 0.18)
				n.position = Vector3(-0.05, -0.24, 0.20)
				n.scale = Vector3.ONE * 1.05
		for mi in n.find_children("*", "MeshInstance3D", true, false):
			var gm := mi as MeshInstance3D
			gm.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
			if gm.mesh == null:
				continue
			# 美术向：原 glTF 的橙木枪托 + 白绷带在冷蓝雨夜里像卡通水枪；
			# 复制 PBR 材质做暗冷调色，保留 normal / ARM 细节，亮部压得更狠
			for si in range(gm.mesh.get_surface_count()):
				var src := gm.get_surface_override_material(si)
				if src == null:
					src = gm.mesh.surface_get_material(si)
				if not (src is StandardMaterial3D):
					continue
				var mat := (src as StandardMaterial3D).duplicate() as StandardMaterial3D
				var lum: float = (mat.albedo_color.r + mat.albedo_color.g + mat.albedo_color.b) / 3.0
				var cool := Color(0.50, 0.56, 0.64) if lum < 0.72 else Color(0.34, 0.39, 0.47)
				mat.albedo_color = mat.albedo_color * cool
				mat.roughness = maxf(mat.roughness, 0.62)
				mat.metallic = minf(mat.metallic, 0.55)
				gm.set_surface_override_material(si, mat)

	muzzle_flash = MeshInstance3D.new()
	var fm := SphereMesh.new()
	fm.radius = 0.075
	fm.height = 0.15
	muzzle_flash.mesh = fm
	var fmat := StandardMaterial3D.new()
	fmat.albedo_color = Color(1.0, 0.86, 0.62)
	fmat.emission_enabled = true
	fmat.emission = Color(1.0, 0.72, 0.38)
	fmat.emission_energy_multiplier = 2.4
	fmat.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	muzzle_flash.material_override = fmat
	muzzle_flash.visible = false
	gun_root.add_child(muzzle_flash)

const FLASH_POS := [Vector3(0.0, 0.02, -0.52), Vector3(0.0, -0.05, -0.24),
	Vector3(0.0, 0.0, -0.20)]

func _switch_to(i: int) -> void:
	cur = clampi(i, 0, WEAPONS.size() - 1)
	reloading = false
	var w: Dictionary = WEAPONS[cur]
	gun_root.position = GUN_POS
	gun_root.visible = true
	for j in range(gun_models.size()):
		gun_models[j].visible = (j == cur)
	gun_root.scale = Vector3.ONE * 0.74
	gun_root.rotation = Vector3(0, GUN_YAW, 0)
	muzzle_flash.position = FLASH_POS[cur]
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
	if main.inputprobe_mode:
		main.probe("_unhandled " + event.get_class())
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
	recoil_pitch = lerpf(recoil_pitch, 0.0, clampf(delta * 13.0, 0.0, 1.0))
	sway = sway.lerp(Vector2.ZERO, clampf(delta * 7.0, 0.0, 1.0))
	var ads_k := 1.0 if ads else 0.0
	gun_root.position = Vector3(lerpf(GUN_POS.x, GUN_ADS.x, ads_k) + sway.x + sin(bob) * 0.006,
		lerpf(GUN_POS.y, GUN_ADS.y, ads_k) + sway.y + cos(bob * 2.0) * 0.005,
		lerpf(GUN_POS.z, GUN_ADS.z, ads_k))
	var rest_yaw := GUN_YAW
	gun_root.rotation.y = lerpf(rest_yaw, 0.0, ads_k)
	cam.fov = lerpf(cam.fov, 62.0 if ads else (82.0 if sprint else 76.0), clampf(delta * 8.0, 0.0, 1.0))
	flash_light.light_energy = maxf(0.0, flash_light.light_energy - delta * 90.0)
	flash_t = maxf(0.0, flash_t - delta)
	if muzzle_flash != null:
		muzzle_flash.visible = flash_t > 0.0
		if muzzle_flash.visible:
			muzzle_flash.scale = Vector3.ONE * (0.6 + flash_t * 7.0)

	if reloading and main.t >= reload_end:
		_finish_reload()
	var w: Dictionary = WEAPONS[cur]
	if firing and not reloading and main.t >= next_fire:
		if bool(w["auto"]) or pressed:
			fire()
		pressed = false
	_update_tracers(delta)

func _ray(from: Vector3, to: Vector3) -> Dictionary:
	# 4=Zed body, 8=Zed head, 16=掩体/墙体；12 会穿墙，改成 28
	var q := PhysicsRayQueryParameters3D.create(from, to, 28)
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
	# 后坐力只做可回落的视角抖动；不再永久累加 pitch（连发会把准星无限抬高）
	recoil_pitch = clampf(recoil_pitch + rec * 0.06, 0.0, 0.14)
	flash_light.light_energy = 3.2
	flash_t = 0.034
	main.play_sfx(str(w["voice"]))
	main.update_weapon_hud(w["name"], ammo[cur], reserve[cur], cur)
	main.crosshair_kick()

	var origin := cam.global_position
	var fwd := -cam.global_transform.basis.z
	var muzzle_world := gun_root.to_global(FLASH_POS[cur])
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
		var end := origin + dir * minf(range_m, 22.0)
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
				# 头部 Area3D 埋在身体胶囊内部，射线永远先撞 body；
				# 用命中点高度补判爆头，恢复核心的处决反馈与 ZED-TIME 加速
				var rel_y: float = res["position"].y - (col as Node3D).global_position.y
				if rel_y > (0.62 if bool(zed.get("crawl")) else 1.45):
					part = "head"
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
	cyl.bottom_radius = 0.012
	cyl.height = 1.0
	mi.mesh = cyl
	var m := StandardMaterial3D.new()
	m.albedo_color = Color(1.0, 0.88, 0.70)
	m.emission_enabled = true
	m.emission = Color(1.0, 0.82, 0.56)
	m.emission_energy_multiplier = 1.8
	m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
	mi.material_override = m
	get_tree().current_scene.add_child(mi)
	mi.global_position = (from + to) * 0.5
	mi.scale = Vector3(1, d.length(), 1)
	mi.look_at(to, Vector3.UP)
	mi.rotate_x(PI / 2.0)
	tracers.append({"mi": mi, "life": 0.052})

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
