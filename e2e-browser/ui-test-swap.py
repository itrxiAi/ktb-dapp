#!/usr/bin/env python3
# swap 页端到端测试：注入 mock 钱包 → 卖出 KTB → 验证报价/兑付
# 前提: signer-server 在 9876；backend 在 3000（新 build）
# 用法: python3 e2e-browser/ui-test-swap.py [role] [amount]
import sys, json, time
from playwright.sync_api import sync_playwright

role = sys.argv[1] if len(sys.argv) > 1 else 'user1'
amount = sys.argv[2] if len(sys.argv) > 2 else '0.2'

wallets = json.load(open('test-wallets.json'))['wallets']
addr = wallets[role]['address']
print(f'[*] 用 {role} ({addr[:12]}…) 测试 swap 卖出 {amount} KTB')

inject = f'window.__TEST_WALLET_ADDRESS = "{addr}";\n' + open('e2e-browser/inject-provider.js').read()

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    ctx = browser.new_context(viewport={'width': 430, 'height': 900})
    ctx.add_init_script(inject)
    page = ctx.new_page()
    page.on('console', lambda m: print(f'  [console.{m.type}]', m.text[:160]) if m.type in ('error','warning') else None)
    page.on('pageerror', lambda e: print('  [pageerror]', str(e)[:200]))

    print('[1] 打开 swap 页...')
    page.goto('http://localhost:3000/zh-HK/swap', wait_until='networkidle', timeout=30000)
    time.sleep(3)
    page.screenshot(path='/tmp/ktb-swap-01-loaded.png')
    print('  [截图] 01-loaded')

    print('[2] 翻到卖出方向（默认 buy，点切换按钮）...')
    page.get_by_label('切換兌換方向').click()
    time.sleep(1)

    print(f'[3] 输入 {amount} ...')
    page.locator('input[inputmode="decimal"]').first.fill(amount)
    time.sleep(2.5)
    page.screenshot(path='/tmp/ktb-swap-02-quoted.png')
    print('  [截图] 02-quoted')

    # 检查是否有拦截性警告（余额不足/金库不足）
    body = page.inner_text('body')
    if '超出錢包餘額' in body:
        print('[X] 输入超出余额，测试终止'); sys.exit(1)
    if '金庫可兌付' in body and '不足' in body:
        print('[!] 金库水位不足被拦截——这本身是正确行为，但无法继续测试卖出'); sys.exit(2)

    print('[4] 点击確認閃兌...')
    page.get_by_text('確認閃兌').click()
    # approve + swap 两笔交易，2 确认各约 5-10 秒
    for i in range(24):
        time.sleep(5)
        body = page.inner_text('body')
        if '兌換成功' in body:
            print(f'[✓] 出现成功提示（{(i+1)*5}秒内）')
            break
        if '取消' in body or '失敗' in body:
            print('[X] 出现错误提示:', [l for l in body.split('\n') if '失敗' in l or '取消' in l][:2])
            sys.exit(1)
    else:
        print('[X] 120秒未出现成功提示')
        page.screenshot(path='/tmp/ktb-swap-03-timeout.png')
        sys.exit(1)

    time.sleep(1)
    page.screenshot(path='/tmp/ktb-swap-03-success.png')
    print('  [截图] 03-success')
    if '真 USDT' in body or '兌付' in body:
        print('[✓] 页面提示了真 USDT 兑付')
    browser.close()
    print('[DONE]')
