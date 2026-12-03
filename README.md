# 北京大学历史学系青年志愿者协会管理平台

本系统供历史学系各学生组织内部使用。一个 Node.js 进程提供中文网页、业务 API 与 SQLite 持久化。数据库保存项目、时长、志愿者档案、图片、审核记录和操作日志。初始数据库加载 13 个组织身份及基础配置。

## 首次启动

在 Windows 上双击 `start-windows.cmd` 启动平台。首次运行时，系统为尚无账号的部门建号，为每个新账号随机生成密码，并在启动终端显示一次。使用临时密码登录后须更改密码，再用新密码登录。青协管理员可在后台重置部门密码，也可运行 `node manage.mjs reset-admin` 重置青协账号密码。使用期间请保持启动窗口打开。

本机启动也可在项目目录执行 `node launch-local.mjs`。需要 Node.js 22.16 或更新的受支持版本。公开部署建议使用新数据库。迁移已有数据时，请在对外开放服务前轮换旧账号的初始密码。

## 服务器首次设置管理员

已有私有初始账号清单时，在服务器项目目录使用正式数据库的 `VOL_DB` 配置，执行 `node manage.mjs import-initial-accounts /path/to/department-initial-accounts.json`。清单是包含各部门 `username` 和 `password` 的 JSON 数组，须保存在只有部署人员能访问的位置。该命令按清单创建缺少的账号，包括尚未创建的青协账号。每个导入的账号首次登录须改密。

### 使用自设管理员密码和随机部门密码

在服务器的 SSH 终端或控制台进入项目目录，使用和正式服务相同的 `VOL_DB` 路径，然后运行以下命令。命令提示输入并确认你自己设置的青协管理员密码，输入时隐藏。默认用户名为 `qingxie`，也可在 `init` 后加自定用户名。

~~~powershell
node manage.mjs init
node manage.mjs init-departments ../department-credentials.txt
~~~

第二条命令为缺少账号的部门按固定账号名建号，并为每个部门生成各自的临时密码。清单路径请放在只有服务器维护人员能访问的目录，项目目录外的 `../department-credentials.txt` 是一个示例。命令不会覆盖已有清单，也不会重置已有账号。省略清单路径时，密码显示在当前终端。

服务启动后，在浏览器打开部署的 HTTPS 网址。青协管理员用刚设置的密码登录，其他部门用各自的临时密码登录并设置新密码，再用新密码登录办理业务。请把清单中的对应一行单独交给每个部门负责人。临时密码遗失时，在「管理后台 → 部门管理 → 管理账号」重置，弹窗会显示本次生成的临时密码，原密码和会话同时失效。

已有青协管理员时，服务器维护人员可以运行 `node manage.mjs add-admin 账号` 新建同级管理员。新账号从登录页进入，首次登录须更改临时密码。恢复指定管理员账号时，运行 `node manage.mjs reset-admin 账号`。

自动部署可通过标准输入提供密码，命令为 `node manage.mjs init --password-stdin`。请由部署环境的密钥管理功能提供输入，登录密码不写入启动参数、公开仓库或服务日志。

| 操作 | 入口 |
| --- | --- |
| 进入全系管理 | 青协账号登录后选择「管理后台」 |
| 填报青协自己的项目和时长 | 选择「业务填报端」 |
| 创建普通部门账号 | 「管理后台 → 部门管理 → 创建账号」 |
| 停用或重置普通部门账号 | 「部门管理 → 管理账号」 |
| 设置志愿北京选项及地址目录 | 「系统设置」 |
| 下载时长录入模板 | 「时长录入」或「时长管理 → 新增时长」 |
| 生成单项目申报资料 | 「志愿北京申报 → 申报预览 → 下载申报资料包」 |

运行无需安装额外 npm 包。命令的工作目录应保持固定，或为 `VOL_DB` 配置绝对路径。Node.js 22 可能显示内置 SQLite 模块的实验性提示。

## 日常使用

### 部门填报与青协审核

1. 普通部门创建草稿，填写项目资料并提交。青协在审核页批准或退回，审批意见可以留空。
2. 青协可在管理后台直接为任意组织创建项目并设置状态。编辑页面可转移项目所属部门，系统同步转移其有效时长记录并记录变更。
3. 已审核的项目开放时长录入。部门可在网页表格中输入或粘贴，也可上传 `.xlsx`。预览成功后可保存草稿或提交审核。管理员可直接录入正式时长。
4. 志愿者编号选填。填写编号时，同一项目、活动日和编号最多保留一条有效时长。系统也会检查姓名、日期和时长完全相同的无编号记录。小时数支持两位小数，录入时校验项目服务日期。
5. 每条审核通过的有效记录计一人次并计入服务时长。去重人数和个人累计时长按编号计算，无编号记录单列人次。同一编号出现不同姓名时，管理员可核对档案。
6. 「删除 / 归档」将有提交、审核历史或关联时长的项目归档，保留项目历史及已获服务时长。单独删除错误时长会将其从有效业务与统计中移除，保留删除日志。

### 志愿北京申报

活动区域默认「北京-北京」，地点默认「北京市海淀区颐和园路5号北京大学」。地区用省级和地级下拉联动，直辖市默认使用同名选项，区县和街道可写入详细地点。区划以 [2025 年末区划名录](https://www.xzqh.org/show/china/2025/index.html)为底表，并补录[草湖市](https://www.xinjiang.gov.cn/xinjiang/tzgg/202604/3691350b13064945947d8f78933ccb3e.shtml)。

项目表单和 Excel 使用北京时间。报名时间和活动海报可留空，图片支持 PNG 和 JPEG。表单固定使用「其它类别」和「默认打卡规则」。青协可在设置中补充服务对象、招募范围和保障选项。

申报预览和 Excel 涵盖基本信息、岗位及培训。资料包包含 Excel 和已上传的图片。管理员可回填志愿北京项目编号。站内审批只使用草稿、待审核、退回修改、审核通过，归档单独处理。升级时，旧的志愿北京相关状态和已结束状态归入审核通过，原审核历史保留。

### 系徽与字标

登录页使用随项目提供的历史学系白色字标，位于 `public/wordmark.png`。若需在侧栏使用独立的圆形系徽，将图片保存为 `public/emblem.jpg` 后重启平台。

## 部署

建议在院系批准的服务器运行单实例，使用内网或 VPN 访问。以专用系统账号运行，分配独立的业务数据目录。组织共用账号的审核日志记录组织账号及显示名称。如需追溯实际经办人，请在部门内部登记账号交接。

| 环境变量 | 默认值或用途 |
| --- | --- |
| `VOL_DB` | `data/platform.sqlite`，生产使用绝对路径 |
| `VOL_HOST` | `127.0.0.1` |
| `VOL_PORT` | `3000` |
| `VOL_ORIGIN` | HTTPS 入口的完整来源，例如 `https://volunteer.example.edu`，省略末尾斜杠 |
| `VOL_HTTPS` | 配置 HTTPS 入口后设为 `1`，启用 Secure Cookie 与 HSTS |
| `VOL_TRUST_PROXY` | 默认关闭。仅在反向代理覆盖 `X-Real-IP` 且后端只监听回环时设为 `1` |

正式部署通过 HTTPS 反向代理提供访问。使用已经配置可信证书的服务器，在 Nginx 对应的 `server` 配置中加入以下位置。

~~~nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    client_max_body_size 6m;
    proxy_read_timeout 35s;
}
~~~

在 Linux 服务器上可由 systemd 管理进程。路径与域名按服务器实际情况替换。管理员初始化和日常备份使用相同的数据库路径和文件权限。

~~~ini
[Unit]
Description=PKU History Volunteer Platform
After=network.target

[Service]
Type=simple
User=volunteer
Group=volunteer
WorkingDirectory=/opt/pku-volunteer
Environment=VOL_DB=/var/lib/pku-volunteer/platform.sqlite
Environment=VOL_ORIGIN=https://volunteer.example.edu
Environment=VOL_HTTPS=1
Environment=VOL_TRUST_PROXY=1
ExecStart=/usr/bin/node /opt/pku-volunteer/server.mjs
Restart=on-failure
UMask=0077

[Install]
WantedBy=multi-user.target
~~~

会话凭据存于 HttpOnly Cookie，数据库保存其摘要。写请求检查 CSRF 令牌，服务端按角色和部门校验访问，登录有尝试频率限制。部门停用、密码重置会撤销已有会话。管理员密码遗失时，由服务器维护人员运行 `node manage.mjs reset-admin`，隐藏输入并确认新密码。命令撤销旧会话并记录重置操作。

## 数据库、备份与恢复

`schema.sql` 提供初始化结构。`db.mjs` 在新数据库中建表并加载组织和配置。项目关联岗位、联系人、图片、审核记录和活动时长。志愿者使用文本编号作为主键。时长记录和时长审核使用独立表。图片作为 BLOB 存在同一数据库内。

### 定期备份

可在系统运行期间执行一致性备份。每次使用新的文件名，命令会校验快照完整性。

~~~powershell
node manage.mjs backup .\backups\platform-20261201.sqlite
~~~

备份含账号哈希、联系方式、志愿者编号、图片和日志。将备份保存在受限目录，按本单位保留周期清理，并另存一份加密副本。生产环境应定期在隔离路径演练恢复。

### 恢复演练与切换

恢复时指向新的数据库文件。程序检查备份版本及完整性，写入新数据库并清除快照中的旧登录会话。原库可保留用于回滚。

~~~powershell
$env:VOL_DB = 'D:\volunteer-recovery\platform.sqlite'
node manage.mjs restore 'D:\volunteer-backups\platform-20261201.sqlite'
$env:VOL_PORT = '3001'
node server.mjs
~~~

恢复核对内容包括账号、项目数量、时长总数、海报读取与审计记录。正式切换时先暂停原服务，再把服务的 `VOL_DB` 指向已验证的新库并重启。

## 测试与验收

~~~powershell
node --test
node --check public/app.mjs
~~~

自动化测试使用独立数据库和 Node 原生 HTTP，通过本地 IPC 向应用请求处理器发送请求。范围包括首次改密、停用与重置、普通部门后台访问拒绝、跨部门数据及图片权限、项目校验和提交、审核记录、管理员直接新增和修改其他部门项目、项目转移与归档、草稿删除、批量预览及审核、时长修改与删除日志、跨项目时长汇总、各级统计、Excel 文本编号及日期、申报导出和备份恢复。测试数据使用独立的临时库。

投用时可在目标电脑和手机浏览器中核对登录、上传海报、粘贴记录、打开导出的 Excel 和普通部门的数据可见范围。
