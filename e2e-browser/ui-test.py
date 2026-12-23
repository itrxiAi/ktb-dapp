#!/usr/bin/env python3
# UI 端到端测试：注入 mock 钱包 → 连接 → UI 买节点
# 前提: signer-server 在 9876 端口运行；backend 在 3000 端口运行
# 用法: python3 e2e-browser/ui-test.py [role] [amount] [period]
import sys, json, time
from playwright.sync_api import sync_playwright

role = sys.argv[1] if len(sys.argv) > 1 else 'user4'
amount = sys.argv[2] if len(sys.argv) > 2 else '50'
period = sys.argv[3] if len(sys.argv) > 3 else '180'

wallets = json.load(open('test-wallets.json'))['wallets']
addr = wallets[role]['address']
print(f'[*] 用 {role} ({addr[:12]}…) 测试 UI 认购 {amount} U / {period}天')

inject = f'window.__TEST_WALLET_ADDRESS = "{addr}";\n' + open('e2e-browser/inject-provider.js').read()

shots = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=False, args=['--disable-web-security'])  # 用系统 Chrome
    ctx = browser.new_context(viewport={'width': 430, 'height': 900})  # 移动端尺寸（这是个移动端界面）
    ctx.add_init_script(inject)
    page = ctx.new_page()
    page.on('console', lambda m: print(f'  [console.{m.type}]', m.text[:160]) if m.type in ('error','warning') else None)
    page.on('pageerror', lambda e: print('  [pageerror]', str(e)[:200]))

    def shot(name):
        path = f'/tmp/ktb-ui-{name}.png'
        page.screenshot(path=path)
        shots.append(path)
        print(f'  [截图] {name}')

    print('[1] 打开节点页...')
    page.goto('http://localhost:3000/zh-HK/node', wait_until='networkidle', timeout=30000)
    time.sleep(2)
    shot('01-loaded')

    print('[2] 找连接按钮...')
    # 页面上通常有 connect 按钮；appkit 的按钮是 <w3m-button> 或自定义按钮
    # 先尝试点击页面中任何"连接/connect/連接"按钮
    connect_clicked = False
    for text in ['連接錢包', '连接钱包', 'Connect', 'Connect Wallet']:
        try:
            btn = page.get_by_text(text, exact=False).first
            if btn.is_visible(timeout=1500):
                btn.click()
                connect_clicked = True
                print(f'  点击了 "{text}"')
                break
        except Exception:
            continue
    if not connect_clicked:
        # 尝试 appkit 的 web component
        try:
            page.click('w3m-button', timeout=2000)
            connect_clicked = True
            print('  点击了 w3m-button')
        except Exception:
            print('  [!] 没找到连接按钮，可能页面结构不同')
    time.sleep(3)
    shot('02-after-connect-click')

    print('[3] appkit 弹窗中选注入钱包...')
    # reown appkit modal 在 shadow DOM 里，playwright 能穿透 shadow DOM
    for text in ['MetaMask', 'Browser Wallet', 'Injected']:
        try:
            opt = page.get_by_text(text, exact=False).first
            if opt.is_visible(timeout=2000):
                opt.click()
                print(f'  选择了 "{text}"')
                break
        except Exception:
            continue
    time.sleep(4)
    shot('03-after-wallet-select')

    print('[4] 检查连接状态并填写认购表单...')
    # 金额输入框
    try:
        page.fill('#node-subscribe-amount', amount, timeout=5000)
        print(f'  填入金额 {amount}')
    except Exception as e:
        print(f'  [!] 找不到金额输入框: {e}')
        shot('04-no-input')
        browser.close()
        sys.exit(1)

    # 选周期（180 是默认就选中的，点击确保）
    try:
        btn180 = page.get_by_text('180天', exact=False).first
        if period == '180' and btn180.is_visible(timeout=1000):
            btn180.click()
        elif period == '360':
            page.get_by_text('360天', exact=False).first.click()
    except Exception:
        pass
    time.sleep(1)
    shot('04-form-filled')

    print('[5] 点击认购按钮...')
    # 认购按钮是渐变背景的大按钮
    try:
        submit = page.locator('button:has-text("認購"), button:has-text("认购"), button:has-text("Subscribe")').last
        submit.click(timeout=3000)
        print('  已点击认购')
    except Exception as e:
        print(f'  [!] 认购按钮点击失败: {e}')
        shot('05-no-submit')
        browser.close()
        sys.exit(1)

    print('[6] 等待链上+API 流程（mock 钱包自动签名）...')
    # 渲染出来的成功/失败提示文本（不是 JS 源码里的）
    success = False
    err_text = None
    for i in range(60):
        time.sleep(2)
        try:
            ok_el = page.get_by_text('認購成功', exact=False)
            if ok_el.count() > 0 and ok_el.first.is_visible():
                success = True
                break
        except Exception:
            pass
        try:
            # 错误提示通常是红色文本；抓常见错误前缀
            for errkey in ['認購失敗', '您已取消', '鏈上轉賬失敗', '請先', '切換']:
                err_el = page.get_by_text(errkey, exact=False)
                if err_el.count() > 0 and err_el.first.is_visible():
                    err_text = err_el.first.inner_text()
                    break
            if err_text:
                break
        except Exception:
            pass
        if i % 10 == 9:
            print(f'  … 已等待 {(i+1)*2}s')
    shot('06-result')
    if success:
        print('  结果: 認購成功 ✓')
    elif err_text:
        print(f'  结果: 页面报错: {err_text}')
    else:
        print('  结果: 超时无提示（看截图）')
    browser.close()

print('\n截图序列:', ' → '.join(shots))
