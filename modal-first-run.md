# 用 Modal 那 $1 跑通 campus-agent（第一次试手，约 10 分钟）

状态：草稿，未实测。账号是 body-cmd 的 Modal Starter，未绑卡，
已解锁额度只有 **$1**（$30 需绑卡，2026-12-02 绑卡时卡 BIN 被拒，未解锁）。
没卡在上面就扣不了钱，用完即停——这是 $1 安全的原因，也是它不够长期挂的原因。

## 先算账（按 Rumi 2026-12-02 给过的 Modal 官网口径）

- 半核 + 256MB 的小任务每天跑 1 小时，一个月约 $0.77，$1 够跑一个多月这种定时脚本。
- 1 核 + 1GB 常驻约 $0.05+/小时，$1 不到一天就烧完——**不要 deploy 后不管它**。
- A10G 出图约 $0.000446/张，$1 约 2200 张（仅作参考，本次不用 GPU）。
- 不要用 Modal 的 Model API：按 token 从第一次请求就计费，不算在 $1 里。

本次计划只花几分钱：一次性的 `modal run` 验证 + 一次短暂的 web 端点测试，
测完立刻停，总成本预计 **< $0.05**。

## 准备（在 campus-agent 目录下）

```bash
pip install modal
modal setup   # 按提示用 body-cmd 的 Modal 账号授权，选已有的工作区 body-cmd
```

## 第 1 步：一次性验证（推荐先做这个，不留常驻服务）

`modal_app.py` 里的 `test_demo` 只在云端跑一次 demo 模式的工具调用
（get_time + calculator，不调大模型，不用 Key），跑完自动结束：

```bash
modal run modal_app.py::test_demo
```

看到工具调用结果即证明：账号能用、代码能在 Modal 上跑、计费正常。
然后去 Modal 网页 Usage 看一眼实际扣了多少，确认是几分钱。

## 第 2 步（可选）：把 /health 和 /chat 挂成临时 web 端点测 5 分钟

```bash
modal serve modal_app.py   # 临时端点，Ctrl+C 即停；不要用 modal deploy 长期挂着
curl <modal 给的 URL>/health
curl -N -X POST <modal 给的 URL>/chat -H "Content-Type: application/json" \
  -d '{"message": "现在几点了？再算 128*46"}'
```

测完按 Ctrl+C 停掉，再去 Usage 确认余额还在 $0.95 以上。
如果以后想长期挂这个机器人，再想办法解锁 $30（或换别的免费托管），
$1 扛不住 24 小时常驻。

## 注意

- `.env` 里不要放真实 Key；demo 模式本来就不用 Key，先跑通部署再说。
- 密钥绝不进 git（和第 1 周验收标准一致）。
- 跑完把 Usage 截图发给 Rumi，确认扣费无异常。
