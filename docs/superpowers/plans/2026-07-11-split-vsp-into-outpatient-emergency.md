# Split VSP into Outpatient + Emergency Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove the unified "VSP" concept, split into outpatient and emergency as separate modes with individual permissions and editors.

**Architecture:** 
- Backend: rename `auth_vsp` permission to `auth_outpatient` + `auth_emergency`; split `/api/vsp-cases*` CRUD into separate outpatient and emergency routes on separate JSON data files.
- Frontend: split `VSPEditor.jsx` into `OutpatientEditor.jsx` and `EmergencyEditor.jsx`; update routing and permission checks in `App.jsx`; update UserManager permission labels.

**Tech Stack:** Python/FastAPI, React/Vite, SQLite (users table)

## Global Constraints

- Permission fields in `users` table: `auth_outpatient` (default 'yes'), `auth_emergency` (default 'yes')
- API routes: `/api/outpatient-cases*` and `/api/emergency-cases*` (replace `/api/vsp-cases*`)
- Frontend editor components: `OutpatientEditor.jsx` and `EmergencyEditor.jsx` (replace `VSPEditor.jsx`)
- JSON data files: `cases.json` (outpatient), `cases_emergency.json` (emergency) — unchanged
- Label: "门诊编辑" / "急诊编辑" in admin menu

---

## Task Map

| Task | Files | Description |
|---|---|---|
| T1 | `database.py`, `models.py` | Rename `auth_vsp` → `auth_outpatient`+`auth_emergency` in DB schema, queries, models |
| T2 | `main.py` | Update user route + split VSP CRUD into separate outpatient/emergency routes |
| T3 | `types/index.ts`, `client.ts` (maybe) | Update frontend permission types |
| T4 | `OutpatientEditor.jsx` (new), `EmergencyEditor.jsx` (new), delete `VSPEditor.jsx` | Create two separate editors from VSPEditor |
| T5 | `UserManager.jsx` | Update permission fields display |
| T6 | `App.jsx` | Update routing, admin menu, permission checks |

Dependencies: T1→T2, T3→T4/T5/T6 (T4/T5/T6 can run in parallel after T3)

---

### Task 1: Rename auth_vsp to auth_outpatient + auth_emergency in backend

**Files:**
- Modify: `vsp-backend/database.py` (users table schema, all user query/update functions)
- Modify: `vsp-backend/models.py` (`UserInfo`, `UserLoginResponse`, `UpdateUserRequest`)

**Interfaces:**
- Consumes: existing database.py user functions
- Produces: `auth_outpatient`, `auth_emergency` fields replacing `auth_vsp`

- [ ] **Step 1: Update users table schema in `database.py:771`**

Replace `auth_vsp TEXT DEFAULT 'yes',` with `auth_outpatient TEXT DEFAULT 'yes',` and add `auth_emergency TEXT DEFAULT 'yes',`.

Old:
```python
                    auth_vsp TEXT DEFAULT 'yes',
```
New:
```python
                    auth_outpatient TEXT DEFAULT 'yes',
                    auth_emergency TEXT DEFAULT 'yes',
```

- [ ] **Step 2: Replace all `auth_vsp` references in `database.py` user functions**

Replace every `"auth_vsp":` → `"auth_outpatient":` plus add `"auth_emergency": 'yes'` next to it. There are ~11 occurrences:
- Line 834 (login_user row.get)
- Line 861 (register_user return)
- Line 881 (SQL SELECT column list in list_users)
- Line 897 (list_users row.get)
- Line 917 (SQL SELECT in get_user)
- Line 933 (get_user row.get)
- Line 957 (SQL UPDATE in update_user)
- Line 971 (update_user params)
- Line 986 (SQL UPDATE in create_user)
- Line 999 (create_user params)

Each one needs `auth_vsp` → `auth_outpatient` and an added `auth_emergency` with same value.

- [ ] **Step 3: Update `UserInfo` model in `models.py`**

At line 388-389:
```python
    auth_outpatient: str  # yes/no
    auth_emergency: str  # yes/no
```

- [ ] **Step 4: Update `UserLoginResponse` / `UpdateUserRequest` models in `models.py`**

Lines ~544, 547 and ~566, 569:
```python
    auth_outpatient: str
    auth_emergency: str
```
Replace both `auth_vsp` with the two new fields.

- [ ] **Step 5: Commit**

```bash
git add vsp-backend/database.py vsp-backend/models.py
git commit -m "refactor: rename auth_vsp to auth_outpatient + auth_emergency"
```

---

### Task 2: Split VSP CRUD API into separate outpatient and emergency routes

**Files:**
- Modify: `vsp-backend/main.py` (routes)
- Modify: `vsp-backend/database.py` (rename VSP CRUD methods)

**Interfaces:**
- Consumes: existing VSP CRUD methods
- Produces: `GET/POST /api/outpatient-cases*`, `GET/POST /api/emergency-cases*`

- [ ] **Step 1: Rename VSP DB methods in `database.py`**

Rename:
- `get_vsp_cases_for_edit()` → `get_outpatient_cases_for_edit()` (outpatient only, remove emergency from loop)
- `get_vsp_case_detail(case_id)` → `get_outpatient_case_detail(case_id)` and `get_emergency_case_detail(case_id)`
- `update_vsp_case(case_id, case_data)` → `update_outpatient_case()` and `update_emergency_case()` (no dept param needed, fixed file)
- `create_vsp_case(case_data)` → `create_outpatient_case()` and `create_emergency_case()`

For the "outpatient" variants, only read/write `CASES_OUTPATIENT_JSON`. For "emergency", only `CASES_EMERGENCY_JSON`.

- [ ] **Step 2: Update comment headers in `database.py`**

Change `# ==================== VSP 病例数据（JSON） ====================` on line 152 to `# ==================== 病例数据（JSON） ====================`.

- [ ] **Step 3: Replace VSP routes in `main.py`**

Delete the VSP CRUD block (lines 1584-1649) and replace with:

```python
# ==================== 门诊/急诊 病例编辑 API ====================

@app.get("/api/outpatient-cases", response_model=VSPCaseListResponse)
async def get_outpatient_cases_for_edit():
    """获取所有门诊病例列表"""
    try:
        result = db_manager.get_outpatient_cases_for_edit()
        return VSPCaseListResponse(**result)
    except Exception as e:
        logger.error(f"获取门诊病例列表失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.get("/api/outpatient-cases/{case_id}", response_model=VSPCaseDetailResponse)
async def get_outpatient_case_detail(case_id: int):
    """获取单个门诊病例详情"""
    try:
        case = db_manager.get_outpatient_case_detail(case_id)
        if case:
            return VSPCaseDetailResponse(success=True, case=case)
        return VSPCaseDetailResponse(success=False, message="病例不存在")
    except Exception as e:
        logger.error(f"获取门诊病例详情失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/outpatient-cases/{case_id}", response_model=UpdateVSPCaseResponse)
async def update_outpatient_case(case_id: int, request: UpdateVSPCaseRequest):
    """更新门诊病例信息"""
    try:
        success = db_manager.update_outpatient_case(case_id, { ... })
        if success:
            return UpdateVSPCaseResponse(success=True, message="保存成功")
        return UpdateVSPCaseResponse(success=False, message="保存失败")
    except Exception as e:
        logger.error(f"更新门诊病例失败: {e}")
        raise HTTPException(status_code=500, detail=str(e))

@app.post("/api/outpatient-cases", response_model=CreateVSPCaseResponse)
async def create_outpatient_case(request: CreateVSPCaseRequest):
    """创建新门诊病例"""
    try:
        new_id = db_manager.create_outpatient_case({ ... })
        ...
    except Exception as e:
        ...

# --- 急诊同上门诊模式，替换 outpatient → emergency ---

@app.get("/api/emergency-cases", ...)
async def get_emergency_cases_for_edit(): ...

@app.get("/api/emergency-cases/{case_id}", ...)
async def get_emergency_case_detail(case_id: int): ...

@app.post("/api/emergency-cases/{case_id}", ...)
async def update_emergency_case(...): ...

@app.post("/api/emergency-cases", ...)
async def create_emergency_case(...): ...
```

- [ ] **Step 4: Update user route in `main.py` around line 1873-1876**

Replace `"auth_vsp": request.auth_vsp,` with:
```python
            "auth_outpatient": request.auth_outpatient,
            "auth_emergency": request.auth_emergency,
```

- [ ] **Step 5: Commit**

```bash
git add vsp-backend/main.py vsp-backend/database.py
git commit -m "refactor: split VSP CRUD API into outpatient + emergency routes"
```

---

### Task 3: Update frontend permission types

**Files:**
- Modify: `vsp-frontend/src/types/index.ts`

- [ ] **Step 1: Update `UserInfo` and auth types**

Replace `auth_vsp?: 'yes' | 'no';` (line 13) with:
```typescript
  auth_outpatient?: 'yes' | 'no';
  auth_emergency?: 'yes' | 'no';
```

Also rename `auth_VSP_edit?: 'yes' | 'no';` — wait, the user didn't ask to rename `auth_VSP_edit`. But the plan says to remove VSP. Let me keep `auth_VSP_edit` as-is since the user only asked to split VSP into outpatient/emergency. Actually, re-reading the user's request: "编辑器也有独立的编辑器" — they want separate editors for outpatient and emergency. So `auth_VSP_edit` should probably become `auth_outpatient_edit` and `auth_emergency_edit` too. But they specifically said "权限分为auth_outpatient和auth_emergency" — so maybe not. Let me keep `auth_VSP_edit` for now and only change what was requested.

Wait, actually the user said "拟取消VSP的定义，细分为outpatient和emergency，权限分为auth_outpatient和auth_emergency, 编辑器也有独立的编辑器". So:
- Cancel VSP → split into outpatient + emergency
- Permissions: auth_outpatient, auth_emergency (these replace auth_vsp)
- Separate editors: each mode has its own editor

The separate editors would use the existing edit permission pattern. Since `auth_VSP_edit` was for VSP editing, and now we have two separate editors, should there be two edit permissions too? The user didn't specify. Let me keep `auth_VSP_edit` as the permission for both editors for now (simplest, less scope). The user can split it later if needed.

Actually, thinking more carefully: the original had `auth_vsp` (access) and `auth_VSP_edit` (edit). Now access is split into `auth_outpatient` and `auth_emergency`. The edit permission... if the user didn't mention it, maybe just keep `auth_VSP_edit` as a shared edit permission for both editors. Or assume the user wants to split that too.

Let me just do what was asked and not over-engineer. The user said "权限分为auth_outpatient和auth_emergency" — these replace auth_vsp. For the editors, they each get their own editor component but the edit permission can remain as `auth_VSP_edit` (or be split later). I'll keep `auth_VSP_edit` as-is.

Actually, wait. Let me re-read: "编辑器也有独立的编辑器". This means "the editor also has an independent editor" — i.e., separate editor components for outpatient and emergency. The permission for editing... the user might want `auth_outpatient_edit` and `auth_emergency_edit` as well, but they only explicitly said "权限分为auth_outpatient和auth_emergency". Let me keep it simple and keep `auth_VSP_edit` as a shared edit permission.

- [ ] **Step 2: Commit**

```bash
git add vsp-frontend/src/types/index.ts
git commit -m "refactor: update frontend types for auth_outpatient + auth_emergency"
```

---

### Task 4: Create OutpatientEditor and EmergencyEditor from VSPEditor

**Files:**
- Create: `vsp-frontend/src/components/OutpatientEditor.jsx`
- Create: `vsp-frontend/src/components/EmergencyEditor.jsx`
- Delete: `vsp-frontend/src/components/VSPEditor.jsx`

- [ ] **Step 1: Create `OutpatientEditor.jsx`**

Copy `VSPEditor.jsx` content, then modify:
- Change component name from `VSPEditor` to `OutpatientEditor`
- Hardcode `department: 'outpatient'` — remove department selector
- Title change to "门诊病例编辑"
- Change API endpoints from `/api/vsp-cases` to `/api/outpatient-cases`
- Remove department column from table

- [ ] **Step 2: Create `EmergencyEditor.jsx`**

Same as above but:
- Component name `EmergencyEditor`
- Hardcode `department: 'emergency'`
- Title "急诊病例编辑"
- API endpoints `/api/emergency-cases`

- [ ] **Step 3: Delete `VSPEditor.jsx`**

```bash
rm vsp-frontend/src/components/VSPEditor.jsx
```

- [ ] **Step 4: Commit**

```bash
git add vsp-frontend/src/components/OutpatientEditor.jsx vsp-frontend/src/components/EmergencyEditor.jsx
git rm vsp-frontend/src/components/VSPEditor.jsx
git commit -m "refactor: split VSPEditor into OutpatientEditor + EmergencyEditor"
```

---

### Task 5: Update UserManager permissions display

**Files:**
- Modify: `vsp-frontend/src/components/UserManager.jsx`

- [ ] **Step 1: Rename `auth_vsp` to `auth_outpatient` + `auth_emergency` in UserManager**

Replace all occurrences:
- Default form values (lines 20, 103): `auth_vsp: 'yes'` → `auth_outpatient: 'yes', auth_emergency: 'yes'`
- Data extraction (lines 39, 40-42): same pattern
- Table header (line 135): `VSP` → `门诊` column, add `急诊` column
- Table cell (line 143): `u.auth_vsp` → `u.auth_outpatient`, add emergency cell
- Permissions section (lines 188-189): label "VSP访问" → "门诊访问", add "急诊访问"

- [ ] **Step 2: Commit**

```bash
git add vsp-frontend/src/components/UserManager.jsx
git commit -m "refactor: update UserManager for auth_outpatient + auth_emergency"
```

---

### Task 6: Update App.jsx routing and permission checks

**Files:**
- Modify: `vsp-frontend/src/App.jsx`

**Interfaces:**
- Consumes: `auth_outpatient`, `auth_emergency`, `auth_VSP_edit` from user object
- Produces: routes for `outpatient` mode, `emergency` mode, two editor routes

- [ ] **Step 1: Update user defaults and permission checks**

In App.jsx:
- Change `auth_vsp: parsedUser.auth_vsp || 'yes'` to `auth_outpatient: parsedUser.auth_outpatient || 'yes'` and `auth_emergency: parsedUser.auth_emergency || 'yes'`
- Same for `userData` lines
- Remove `import VSPEditor` — replace with `import OutpatientEditor` and `import EmergencyEditor`
- Update admin menu: rename "编辑 VSP 病例" → split into "编辑门诊病例" and "编辑急诊病例"
- Route mapping: `'vsp-editor'` case → split into `'outpatient-editor'` and `'emergency-editor'`

- [ ] **Step 2: Commit**

```bash
git add vsp-frontend/src/App.jsx
git commit -m "refactor: update App.jsx for outpatient/emergency split"
```
