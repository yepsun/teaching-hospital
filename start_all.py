#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
启动脚本：同时启动前端和后端服务（带自动重启和日志保存功能）
"""

import subprocess
import sys
import os
import time
import signal
import threading
import requests
import webbrowser
from pathlib import Path
from datetime import datetime
from dataclasses import dataclass
from typing import Optional, Callable

# ==================== 配置区域 ====================
@dataclass(frozen=True)
class Config:
    """集中配置"""
    # 端口配置
    BACKEND_PORT: int = 8001
    FRONTEND_PORT: int = 5173

    # 路径配置
    BACKEND_DIR: str = "vsp-backend"
    FRONTEND_DIR: str = "vsp-frontend"
    LOG_DIR: str = "logs"

    # 重启配置
    MAX_RESTARTS: int = 10
    RESTART_DELAY: int = 3
    HEALTH_CHECK_RETRIES: int = 30
    HEALTH_CHECK_INTERVAL: float = 1.0

    # 后端模块依赖
    REQUIRED_MODULES: tuple = ("fastapi", "dashscope", "openai", "sqlalchemy")

CONFIG = Config()

# ==================== 颜色定义 ====================
class Colors:
    """颜色输出"""
    GREEN = '\033[92m'
    BLUE = '\033[94m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    CYAN = '\033[96m'
    RESET = '\033[0m'

# ==================== 日志管理器 ====================
class LogManager:
    """统一的日志管理器，避免重复打开文件"""

    def __init__(self, log_dir: Path):
        self.log_dir = log_dir
        self.log_dir.mkdir(exist_ok=True)

        timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
        self.system_file = self._open(log_dir / f"system_{timestamp}.log")
        self.backend_file = self._open(log_dir / f"backend_{timestamp}.log")
        self.frontend_file = self._open(log_dir / f"frontend_{timestamp}.log")
        self._lock = threading.Lock()

    def _open(self, path: Path) -> Optional[object]:
        """安全地打开日志文件"""
        try:
            return open(path, 'a', encoding='utf-8', buffering=1)
        except Exception:
            return None

    def _write(self, file: Optional[object], msg: str):
        """线程安全地写入文件"""
        if file:
            with self._lock:
                try:
                    file.write(msg + '\n')
                    file.flush()
                except Exception:
                    pass

    def log(self, msg: str, color: str = Colors.RESET, log_to_file: bool = True):
        """打印带颜色的日志，同时保存到系统日志"""
        timestamp = datetime.now().strftime("%H:%M:%S")
        log_msg = f"[{timestamp}] {msg}"
        print(f"{color}{log_msg}{Colors.RESET}")

        if log_to_file:
            self._write(self.system_file, log_msg)

    def log_backend(self, msg: str):
        """记录后端日志"""
        timestamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        self._write(self.backend_file, f"[{timestamp}] {msg}")

    def log_frontend(self, msg: str):
        """记录前端日志"""
        timestamp = datetime.now().strftime("%H:%M:%S.%f")[:-3]
        self._write(self.frontend_file, f"[{timestamp}] {msg}")

    def close(self):
        """关闭所有日志文件"""
        for f in (self.system_file, self.backend_file, self.frontend_file):
            if f:
                try:
                    f.close()
                except Exception:
                    pass

    def __enter__(self):
        return self

    def __exit__(self, *_exc_info):
        self.close()

# ==================== 信号处理 ====================
class SignalHandler:
    """跨平台的信号处理"""

    def __init__(self):
        self.shutdown_requested = False
        self._setup_handlers()

    def _setup_handlers(self):
        """设置信号处理器（兼容Windows）"""
        signal.signal(signal.SIGINT, self._handler)
        if hasattr(signal, 'SIGTERM'):
            signal.signal(signal.SIGTERM, self._handler)

    def _handler(self, _signum, _frame):
        """处理系统信号"""
        self.shutdown_requested = True

# ==================== 进程管理 ====================
class ProcessManager:
    """进程管理器"""

    def __init__(self, logger: LogManager, signal_handler: SignalHandler):
        self.logger = logger
        self.signal = signal_handler
        self.project_root = Path(__file__).parent
        self.stop_event = threading.Event()
        self.restart_event = threading.Event()

    def find_python_cmd(self, backend_dir: Path) -> str:
        """查找Python命令（优先虚拟环境）"""
        # macOS / Linux
        venv_python_unix = backend_dir / "venv" / "bin" / "python"
        if venv_python_unix.exists():
            return str(venv_python_unix)

        # Windows
        venv_python_win = backend_dir / "venv" / "Scripts" / "python.exe"
        if venv_python_win.exists():
            return str(venv_python_win)

        return "python"

    def find_npm(self) -> Optional[str]:
        """查找 npm 可执行文件"""
        possible_paths = [
            "npm.cmd",
            "npm",
            r"C:\Program Files\nodejs\npm.cmd",
            r"C:\Program Files (x86)\nodejs\npm.cmd",
            os.path.expandvars(r"%APPDATA%\npm\npm.cmd"),
            os.path.expandvars(r"%LOCALAPPDATA%\Programs\nodejs\npm.cmd"),
        ]

        for path in possible_paths:
            try:
                result = subprocess.run(
                    [path, "--version"],
                    capture_output=True,
                    text=True,
                    timeout=5,
                    shell=path.endswith('.cmd')
                )
                if result.returncode == 0:
                    return path
            except Exception:
                continue

        # 使用 where 命令查找
        try:
            result = subprocess.run(
                ["where", "npm"],
                capture_output=True,
                text=True,
                timeout=5
            )
            if result.returncode == 0:
                for p in result.stdout.strip().split('\n'):
                    if p.strip():
                        return p.strip()
        except Exception:
            pass

        return None

    def check_dependencies(self, backend_dir: Path, python_cmd: str) -> bool:
        """检查并安装依赖（简化版：直接尝试安装缺失的）"""
        self.logger.log("📦 检查后端依赖...", Colors.BLUE)

        # 快速检查：尝试导入所有模块
        check_script = ";".join(f"import {m}" for m in CONFIG.REQUIRED_MODULES)
        result = subprocess.run(
            [python_cmd, "-c", check_script],
            capture_output=True,
            timeout=10
        )

        if result.returncode == 0:
            self.logger.log("✅ 所有依赖已安装", Colors.GREEN)
            return True

        # 有缺失，尝试安装
        self.logger.log("⚠️ 发现缺失依赖，正在安装...", Colors.YELLOW)
        result = subprocess.run(
            [python_cmd, "-m", "pip", "install", "-r", "requirements.txt"],
            cwd=str(backend_dir),
            capture_output=True,
            text=True,
            timeout=120
        )

        if result.returncode == 0:
            self.logger.log("✅ 依赖安装完成", Colors.GREEN)
            return True

        self.logger.log(f"❌ 依赖安装失败: {result.stderr[:200]}", Colors.RED)
        return False

    def check_backend_health(self) -> bool:
        """检查后端服务健康状态"""
        for i in range(CONFIG.HEALTH_CHECK_RETRIES):
            try:
                response = requests.get(
                    f"http://localhost:{CONFIG.BACKEND_PORT}/",
                    timeout=2
                )
                if response.status_code == 200:
                    return True
            except requests.exceptions.ConnectionError:
                if i < 5 or i % 5 == 0:
                    self.logger.log(f"   健康检查 {i+1}/{CONFIG.HEALTH_CHECK_RETRIES}...", Colors.BLUE)
            except Exception as e:
                if i < 5 or i % 5 == 0:
                    self.logger.log(f"   健康检查 {i+1}/{CONFIG.HEALTH_CHECK_RETRIES}: {e}", Colors.YELLOW)
            time.sleep(CONFIG.HEALTH_CHECK_INTERVAL)
        return False

    def kill_process_on_port(self, port: int):
        """查找并终止占用指定端口的进程（跨平台）"""
        pids = set()

        # macOS / Linux: 使用 lsof
        try:
            result = subprocess.run(
                ["lsof", "-ti", f":{port}"],
                capture_output=True, text=True
            )
            if result.returncode == 0:
                for line in result.stdout.strip().split('\n'):
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        pid = int(line)
                        pids.add(pid)
                    except ValueError:
                        continue
        except Exception:
            pass

        # Windows: 使用 netstat + taskkill
        if not pids:
            try:
                result = subprocess.run(
                    ["netstat", "-ano"],
                    capture_output=True, text=True
                )
                for line in result.stdout.strip().split('\n'):
                    line = line.strip()
                    if not line:
                        continue
                    parts = line.split()
                    if len(parts) >= 5:
                        local_addr = parts[1]
                        if local_addr.endswith(f":{port}"):
                            try:
                                pid = int(parts[-1])
                                pids.add(pid)
                            except ValueError:
                                continue
            except Exception:
                pass

        for pid in pids:
            if pid == os.getpid():
                continue
            try:
                if sys.platform == "win32":
                    subprocess.run(["taskkill", "/F", "/PID", str(pid)], capture_output=True)
                else:
                    subprocess.run(["kill", "-9", str(pid)], capture_output=True)
                self.logger.log(
                    f"   已终止占用端口 {port} 的进程 PID: {pid}",
                    Colors.YELLOW
                )
            except Exception:
                pass

    def start_backend(self, restart_count: int = 0) -> subprocess.Popen:
        """启动后端服务"""
        backend_dir = self.project_root / CONFIG.BACKEND_DIR

        # 启动前强制释放端口
        self.kill_process_on_port(CONFIG.BACKEND_PORT)
        time.sleep(0.5)

        if restart_count > 0:
            self.logger.log(f"🔄 第 {restart_count} 次尝试重启后端服务...", Colors.YELLOW)
        else:
            self.logger.log("🚀 正在启动后端服务...", Colors.BLUE)

        python_cmd = self.find_python_cmd(backend_dir)
        self.logger.log(f"   Python: {python_cmd}", Colors.BLUE)

        # 只在第一次启动时检查依赖
        if restart_count == 0 and not self.check_dependencies(backend_dir, python_cmd):
            raise RuntimeError("后端依赖安装失败")

        try:
            process = subprocess.Popen(
                [python_cmd, "main.py"],
                cwd=str(backend_dir),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                bufsize=1,
                universal_newlines=True,
                encoding='utf-8',
                errors='replace'
            )
            self.logger.log(f"   后端进程已创建，PID: {process.pid}", Colors.BLUE)
        except Exception as e:
            self.logger.log(f"❌ 启动后端进程失败: {e}", Colors.RED)
            raise

        # 后台健康检查
        def check_health_async():
            if self.check_backend_health():
                self.logger.log("✅ 后端服务健康检查通过", Colors.GREEN)
            else:
                self.logger.log("⚠️ 后端服务健康检查未通过", Colors.YELLOW)

        threading.Thread(target=check_health_async, daemon=True).start()

        self.logger.log(f"✅ 后端进程已启动 (http://localhost:{CONFIG.BACKEND_PORT})", Colors.GREEN)
        return process

    def start_frontend(self) -> subprocess.Popen:
        """启动前端服务"""
        frontend_dir = self.project_root / CONFIG.FRONTEND_DIR
        self.logger.log("🚀 正在启动前端服务...", Colors.BLUE)

        npm_cmd = self.find_npm()
        if not npm_cmd:
            raise FileNotFoundError("找不到 npm")

        self.logger.log(f"   npm: {npm_cmd}", Colors.BLUE)

        use_shell = npm_cmd.endswith('.cmd') or ' ' in npm_cmd

        try:
            process = subprocess.Popen(
                [npm_cmd, "run", "dev"],
                cwd=str(frontend_dir),
                stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT,
                shell=use_shell,
                bufsize=1,
                universal_newlines=True,
                encoding='utf-8',
                errors='replace'
            )
            self.logger.log(f"   前端进程已创建，PID: {process.pid}", Colors.BLUE)
        except Exception as e:
            self.logger.log(f"❌ 启动前端进程失败: {e}", Colors.RED)
            raise

        self.logger.log(f"✅ 前端服务已启动 (http://localhost:{CONFIG.FRONTEND_PORT})", Colors.GREEN)
        return process

    def stream_output(self, process: subprocess.Popen, prefix: str, color: str,
                      log_func: Callable[[str], None]):
        """实时输出子进程的输出"""
        try:
            while not self.stop_event.is_set():
                line = process.stdout.readline()
                if not line:
                    break

                line = line.rstrip()
                if line:
                    print(f"{color}[{prefix}]{Colors.RESET} {line}")
                    log_func(line)
        except Exception as e:
            error_msg = f"日志输出异常: {e}"
            print(f"{Colors.RED}[{prefix}] {error_msg}{Colors.RESET}")
            log_func(error_msg)

    def monitor_process(self, process: subprocess.Popen, name: str) -> Optional[int]:
        """监控进程，如果退出返回退出码"""
        while not self.stop_event.is_set():
            exit_code = process.poll()
            if exit_code is not None:
                self.logger.log(f"❌ {name}服务异常退出，退出码: {exit_code}", Colors.RED)
                return exit_code
            time.sleep(0.5)
        return None

    def diagnose_backend_issue(self):
        """诊断后端问题"""
        self.logger.log("\n🔍 正在诊断后端问题...", Colors.CYAN)

        # 检查端口占用
        try:
            result = subprocess.run(
                ["netstat", "-ano", "|", "findstr", f":{CONFIG.BACKEND_PORT}"],
                capture_output=True,
                text=True,
                shell=True
            )
            if f":{CONFIG.BACKEND_PORT}" in result.stdout:
                self.logger.log(f"⚠️ 端口 {CONFIG.BACKEND_PORT} 已被占用", Colors.YELLOW)
        except Exception:
            pass

        # 检查 SQLite 数据库文件
        try:
            db_path = self.project_root / CONFIG.BACKEND_DIR / "threestages.db"
            if db_path.exists():
                self.logger.log(f"✅ SQLite 数据库存在: {db_path}", Colors.GREEN)
            else:
                self.logger.log(f"ℹ️ SQLite 数据库尚未创建（首次运行会自动创建）", Colors.BLUE)
        except Exception as e:
            self.logger.log(f"❌ 检查数据库文件失败: {e}", Colors.RED)

    def stop_process(self, process: Optional[subprocess.Popen], name: str):
        """安全停止进程"""
        if not process:
            return

        try:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
            self.logger.log(f"✅ {name}服务已停止", Colors.GREEN)
        except Exception:
            pass

# ==================== 主程序 ====================
def main():
    """主函数"""
    log_dir = Path(__file__).parent / CONFIG.LOG_DIR

    with LogManager(log_dir) as logger:
        logger.log("=" * 60, Colors.YELLOW)
        logger.log("     VSP 虚拟标准病人问诊系统 - 一键启动脚本", Colors.YELLOW)
        logger.log(f"📁 日志保存位置: {log_dir}", Colors.CYAN)
        logger.log("=" * 60, Colors.YELLOW)

        signal_handler = SignalHandler()
        pm = ProcessManager(logger, signal_handler)

        backend_process: Optional[subprocess.Popen] = None
        frontend_process: Optional[subprocess.Popen] = None
        backend_thread: Optional[threading.Thread] = None
        frontend_thread: Optional[threading.Thread] = None
        restart_count = 0

        try:
            # 启动后端
            logger.log("🚀 步骤1: 启动后端服务...", Colors.BLUE)
            backend_process = pm.start_backend()

            backend_thread = threading.Thread(
                target=pm.stream_output,
                args=(backend_process, "后端", Colors.BLUE, logger.log_backend),
                daemon=True
            )
            backend_thread.start()

            time.sleep(2)

            # 启动前端
            logger.log("🚀 步骤2: 启动前端服务...", Colors.BLUE)
            try:
                frontend_process = pm.start_frontend()

                time.sleep(3)
                if frontend_process.poll() is not None:
                    logger.log(f"⚠️ 前端服务启动后立即退出", Colors.YELLOW)
                else:
                    logger.log("   前端服务运行正常", Colors.GREEN)
            except Exception as e:
                logger.log(f"❌ 启动前端服务失败: {e}", Colors.RED)
                frontend_process = None

            logger.log("\n" + "=" * 60, Colors.GREEN)
            logger.log("🎉 所有服务已启动！", Colors.GREEN)
            logger.log(f"📱 前端地址: http://localhost:{CONFIG.FRONTEND_PORT}", Colors.GREEN)
            logger.log(f"🔌 后端地址: http://localhost:{CONFIG.BACKEND_PORT}", Colors.GREEN)
            logger.log("=" * 60, Colors.GREEN)
            logger.log("\n按 Ctrl+C 停止所有服务\n", Colors.YELLOW)

            # 自动打开前端网页
            try:
                webbrowser.open(f"http://localhost:{CONFIG.FRONTEND_PORT}")
                logger.log("🌐 已自动打开浏览器", Colors.GREEN)
            except Exception as e:
                logger.log(f"⚠️ 自动打开浏览器失败: {e}", Colors.YELLOW)

            # 启动前端日志线程
            if frontend_process:
                frontend_thread = threading.Thread(
                    target=pm.stream_output,
                    args=(frontend_process, "前端", Colors.GREEN, logger.log_frontend),
                    daemon=True
                )
                frontend_thread.start()

            # 主循环
            loop_count = 0
            while not signal_handler.shutdown_requested:
                loop_count += 1

                # 检查后端是否需要重启
                backend_status = backend_process.poll()
                if backend_status is not None:
                    logger.log(f"❌ 后端服务已退出，退出码: {backend_status}", Colors.RED)

                    if restart_count >= CONFIG.MAX_RESTARTS:
                        logger.log(f"❌ 超过最大重启次数，停止服务", Colors.RED)
                        pm.diagnose_backend_issue()
                        break

                    restart_count += 1
                    logger.log(f"⏳ {CONFIG.RESTART_DELAY}秒后重启...", Colors.YELLOW)
                    time.sleep(CONFIG.RESTART_DELAY)

                    # 停止旧日志线程
                    pm.stop_event.set()
                    if backend_thread:
                        backend_thread.join(timeout=2)
                    pm.stop_event.clear()

                    pm.diagnose_backend_issue()

                    # 启动新后端
                    backend_process = pm.start_backend(restart_count)

                    # 启动新日志线程
                    backend_thread = threading.Thread(
                        target=pm.stream_output,
                        args=(backend_process, "后端", Colors.BLUE, logger.log_backend),
                        daemon=True
                    )
                    backend_thread.start()

                # 检查前端是否退出
                if frontend_process and frontend_process.poll() is not None:
                    logger.log(f"❌ 前端服务已退出", Colors.RED)
                    break

                time.sleep(0.5)

            if signal_handler.shutdown_requested:
                logger.log("\n\n🛑 正在停止所有服务...", Colors.YELLOW)

        except Exception as e:
            logger.log(f"\n❌ 错误: {e}", Colors.RED)
            import traceback
            logger.log(traceback.format_exc(), Colors.RED)
        finally:
            pm.stop_event.set()
            pm.stop_process(backend_process, "后端")
            pm.stop_process(frontend_process, "前端")
            logger.log(f"\n📁 日志文件已保存到: {log_dir}", Colors.CYAN)
            logger.log("\n👋 再见！", Colors.YELLOW)

if __name__ == "__main__":
    main()
