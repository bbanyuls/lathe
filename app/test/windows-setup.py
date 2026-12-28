"""Install through the visible wizard on a disposable Windows runner."""
from pathlib import Path
from pywinauto import Application

setup, = Path("release").glob("Lathe-*-x64.exe")
shots = Path("test/.out/shots")
shots.mkdir(parents=True, exist_ok=True)
app = Application(backend="win32").start(f'"{setup.resolve()}"', wait_for_idle=False)
wizard = app.window(class_name="#32770", title_re=".*Lathe.*")
wizard.wait("ready", timeout=60)


def button(label):
    control = wizard.child_window(class_name="Button", title_re=label, visible_only=True)
    control.wait("ready", timeout=120)
    return control.wrapper_object()


try:
    wizard.child_window(title="Install Lathe", class_name="Static").wait("visible", timeout=30)
    install = button(r"^&?Install$")
    wizard.capture_as_image().save(shots / "windows-welcome.png")
    install.click()
    finish = button(r"^&?Finish$")
    wizard.capture_as_image().save(shots / "windows-finish.png")
    # The next test launches this copy with an isolated user profile.
    launch = button(r".*Lathe.*")
    if launch.get_check_state():
        launch.click()
    assert not launch.get_check_state()
    finish.click()
    app.wait_for_process_exit(timeout=30)
except Exception:
    if wizard.exists():
        wizard.print_control_identifiers()
        wizard.capture_as_image().save(shots / "windows-setup-error.png")
    raise
