#!/usr/bin/env python3
# OTC 闪兑端到端测试：买入方向，真U付款 → 后台发货 KTB
# 用法: python3 e2e-browser/ui-test-otc.py [role] [amount]
import sys, json, time
from playwright.sync_api import sync_playwright

role = sys.argv[1] if len(sys.argv) > 1 else 'user1'
amount = sys.argv[2] if len(sys.argv) > 2 else '1'

wallets = json.load(open('test-wallets.json'))['wallets']
addr = wallets[role]['address']
print(f'[*] {role} ({addr[:12]}…) OTC 买入 {amount} U')

inject = f'window.__TEST_WALLET_ADDRESS = "{addr}";\n' + open('e2e-browser/inject-provider.js').read()

with sync_playwright() as p:
    browser = p.chromium.launch(channel='chrome', headless=True)
    ctx = browser.new_context(viewport={'width': 430, 'height': 900})
    ctx.add_init_script(inject)
    page = ctx.new_page()
    page.on('console', lambda m: print(f'  [console.{m.type}]', m.text[:160]) if m.type in ('error','warning') else None)
    page.on('pageerror', lambda e: print('  [pageerror]', str(e)[:200]))

    print('[1] 打开 swap 页（默认买入方向）...')
    page.goto('http://localhost:3000/zh-HK/swap', wait_until='networkidle', timeout=30000)
    time.sleep(3)
    page.screenshot(path='/tmp/ktb-otc-01-loaded.png')

    print(f'[2] 输入 {amount} USDT...')
    page.locator('input[inputmode="decimal"]').first.fill(amount)
    time.sleep(2.5)
    page.screenshot(path='/tmp/ktb-otc-02-input.png')
    body = page.inner_text('body')
    if '超出' in body:
        print('[X] 余额不足'); sys.exit(1)

    print('[3] 点击確認閃兌（转账+签名全自动）...')
    page.get_by_text('確認閃兌').click()
    # 等发货状态出现（转账确认+提交+后端验证）
    shipped = False
    for i in range(12):
        time.sleep(5)
        body = page.inner_text('body')
        if '發貨' in body or '发货' in body or '處理中' not in body and ('成功' in body or '完成' in body):
            print(f'[✓] 进入发货/完成状态（{(i+1)*5}s）')
            shipped = True
            break
        if '失敗' in body or '取消' in body or '錯誤' in body:
            print('[X] 错误:', [l for l in body.split('\n') if any(k in l for k in ('失敗','取消','錯誤','Error'))][:2])
            page.screenshot(path='/tmp/ktb-otc-03-error.png')
            sys.exit(1)
    page.screenshot(path='/tmp/ktb-otc-03-progress.png')

    print('[4] 等热钱包发货（cron 每分钟跑，最多 5 分钟）...')
    import urllib.request
    for i in range(30):
        time.sleep(10)
        try:
            with urllib.request.urlopen(f'http://localhost:3000/api/swap/orders?address={addr}') as r:
                orders = json.load(r)['data']
            if orders:
                o = orders[0]
                print(f'  订单状态: {o.get("status")} / delivery: {o.get("delivery_status")} ({(i+1)*10}s)')
                if o.get('delivery_status') == 'CONFIRMED':
                    print(f'[✓✓] KTB 已链上发货! tx: {o.get("delivery_tx_hash")}')
                    print(f'      付 {o.get("usdt_amount")} U @ 池价 {o.get("pool_price")} → {o.get("ktb_amount")} KTB')
                    sys.exit(0)
                if o.get('delivery_status') == 'FAILED' or o.get('status') == 'FAILED':
                    print('[X] 发货失败:', o.get('delivery_error'))
                    sys.exit(1)
        except Exception as e:
            print('  查询异常', e)
    print('[X] 5 分钟未发货')
    sys.exit(1)
