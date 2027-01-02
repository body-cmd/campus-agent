# 工大口袋 · Android M1

**临时开发签名，M5 换正式签名后需卸载重装**。卸载会清除本机课表，请先导出。

在仓库根目录使用项目的 Python 环境运行 `python -m mobile.build_assets`。
生成的 `mobile/frontend-dist/` 仅供 Tauri 打包。每次构建重新生成，Web 部署无需此步骤。

首页只向原生 ask 命令传递用户提交的问题。课表复用本机存储，不加载账号与同步模块。
竞赛日期与窗口状态以打包时的快照为准。地图引擎、工作线程和地点数据随包提供。

## 构建 Android 双架构演示包

使用 Linux、JDK 21、Node 24、Rust stable、Android SDK（平台 36、37，Build Tools 36、37）及 NDK 27.2.12479018。
设置 JAVA_HOME、ANDROID_HOME、NDK_HOME 并激活仓库 Python 虚拟环境。Gradle wrapper 和 Tauri CLI 版本已锁定。
不需要重新初始化 Android 工程。仅在首次构建时在仓库外创建开发证书，切勿使用正式密钥。

```bash
rustup target add aarch64-linux-android x86_64-linux-android
(
  umask 077
  mkdir -p "$HOME/.local/share/gongda-koudai-m1"
  cd "$HOME/.local/share/gongda-koudai-m1" || exit 1
  test ! -e dev.p12 || exit 1
  openssl rand -hex 24 >pass
  keytool -genkeypair -alias body-cmd -keystore dev.p12 -storetype PKCS12 \
    -storepass:file pass -keyalg RSA -keysize 3072 -validity 365 -dname CN=body-cmd
)
bash mobile/build-apk.sh /media/body/Shared/gongda-koudai-m1
```

签名后核对包名 `com.bodycmd.campusagent`、ARM64 和 x86_64 两种 ABI，以及证书和权限。
安装后开启飞行模式冷启动，分别验证课表粘贴导入后重开、竞赛搜索、地图搜索与 3D 切换、问答离线提示。恢复网络后测试校园问答。
