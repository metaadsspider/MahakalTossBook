from playwright.sync_api import sync_playwright
import shutil
import time
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=shutil.which('chromium'),headless=True)
    page=browser.new_page()
    page.set_default_timeout(5000)
    errors=[]
    page.on('pageerror',lambda err:errors.append(str(err)))
    page.on('requestfailed',lambda req:print('Failed',req.url,req.failure))
    def click(name):
        page.get_by_role('button',name=name,exact=True).click()
    def fields(*values):
        for i,value in enumerate(values):
            page.locator('input').nth(i).fill(value)
    def login(user,password):
        page.goto('http://127.0.0.1:4174/login')
        fields(user,password)
        click('Login')
    def setup():
        page.get_by_text('Change Login Password',exact=True).wait_for()
        fields('local-temp','new-local','new-local')
        click('Update Password')
        page.get_by_placeholder('4+ characters').wait_for()
        fields('pass-pay','pass-pay')
        click('Set Withdrawal Password')
        page.get_by_role('checkbox').check()
        click('Accept & Continue')
    try:
        login('localowner','local-temp')
        page.wait_for_url('**/onboarding')
        setup()
        page.wait_for_url('**/panel')
        page.reload()
        page.get_by_text('House P/L',exact=True).wait_for()
        for tab in ['Matches','Deposits','Withdrawals','Referrals','Admins','Audit Log','Settings','Users & Coins']:
            click(tab)
            page.wait_for_timeout(400)
            assert page.locator('.panel-body').inner_text().strip(),tab
        click('＋ Create User')
        user='player'+str(int(time.time()))
        page.get_by_placeholder('lowercase, 3-20 chars').fill(user)
        page.get_by_placeholder('auto-generate').fill('local-temp')
        click('Create Account')
        page.locator('.tp').first.wait_for()
        page.locator('.x-btn').click()
        click('Logout')
        page.set_viewport_size({'width':390,'height':844})
        login(user,'local-temp')
        setup()
        page.wait_for_url('http://127.0.0.1:4174/')
        page.reload()
        for tab in ['Bets','Passbook','Wallet','Profile']:
            click(tab)
            page.wait_for_timeout(300)
            assert page.locator('.page').inner_text().strip(),tab
        click('Logout')
        login(user,'new-local')
        page.get_by_text(user,exact=True).first.wait_for()
        assert not errors,errors
        print('Browser owner + mobile player passed')
    except Exception:
        print(page.url,page.locator('body').inner_text()[:500],errors)
        raise
    finally:
        browser.close()
