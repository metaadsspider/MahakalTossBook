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
    def layout(name):
        page.wait_for_timeout(250)
        width=page.evaluate('document.documentElement.scrollWidth')
        assert width<=page.viewport_size['width']+1,(name,width,page.viewport_size)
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
        for width in [1440,1024,768,390,320]:
            page.set_viewport_size({'width':width,'height':900})
            layout('overview')

        for tab in ['Matches','Deposits','Withdrawals','Referrals','Admins','Audit Log','Settings','Users & Coins']:
            click(tab)
            page.wait_for_timeout(400)
            assert page.locator('.panel-body').inner_text().strip(),tab
            layout(tab)
            if tab=='Settings':
                page.locator('#telegram_recovery_url').fill('@test_contact')
                click('Save Settings')
                page.get_by_text('Settings saved',exact=True).wait_for()
        page.evaluate('''async () => {
          const t=localStorage.getItem('tossking_token');
          const url=performance.getEntriesByType('resource').find(r=>r.name.endsWith('/api/settings')).name;
          if (new URL(url).hostname !== '127.0.0.1') throw Error('Local test only');
          for (let n=0;n<3;n++) {
            const res=await fetch(new URL('/api/admin/matches',url),{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({title:'Cricket '+n,teamA:'Delhi',teamB:'Mumbai',badge:'popular',endTime:Date.now()+3600000})});
            if(!res.ok)throw Error('Could not create local match');
          }
        }''')
        click('Matches')
        page.locator('.cards-table tbody tr').first.wait_for()
        layout('match administration')
        click('Users & Coins')
        click('＋ Create User')
        user='player'+str(int(time.time()))
        page.get_by_placeholder('lowercase, 3-20 chars').fill(user)
        page.get_by_placeholder('auto-generate').fill('local-temp')
        click('Create Account')
        page.locator('.tp').first.wait_for()
        page.locator('.x-btn').click()
        page.get_by_text(user,exact=True).first.wait_for()
        layout('account')

        click('Logout')
        page.set_viewport_size({'width':390,'height':844})
        login(user,'local-temp')
        setup()
        page.wait_for_url('http://127.0.0.1:4174/')
        page.reload()
        for tab in ['Bets','Passbook','Wallet','Profile']:
            click(tab)
            page.wait_for_timeout(300)
            layout(tab)
            assert page.locator('.book-head strong').inner_text()=='Mahakal Toss Book'
            assert page.locator('.book-head img').evaluate('img=>img.naturalWidth>0')
            assert page.locator('.page').inner_text().strip(),tab
        click('Logout')
        login(user,'new-local')
        page.get_by_text(user,exact=True).first.wait_for()
        for width in [320,360,768,1024,1440]:
            page.set_viewport_size({'width':width,'height':750})
            layout('home')
            assert page.locator('.match-card').count()==3
            if width==320:
                page.locator('.mc-cta button').first.click()
                layout('bet dialog')
                page.locator('.x-btn').click()
        click('Profile')
        click('Logout')
        page.set_viewport_size({'width':320,'height':600})
        page.get_by_placeholder('Your game ID').fill(user)
        layout('login')
        click('Forgot password?')
        link=page.get_by_role('link',name='Open Telegram').get_attribute('href')
        assert link.startswith('https://t.me/test_contact?text=') and user in link and 'new-local' not in link
        layout('recovery')

        click('Back to login')
        login('localowner','new-local')
        page.locator('.shortcut').first.click()
        click('Reset password')
        gen=page.get_by_role('button',name='Generate temporary password')
        assert gen.is_disabled()
        page.get_by_role('checkbox').check()
        gen.click()
        temp=page.locator('.tp').inner_text()
        click('Done')
        click('Logout')
        login(user,temp)
        page.get_by_text('Change Login Password',exact=True).wait_for()
        fields(temp,'changed-again','changed-again')
        click('Update Password')
        page.wait_for_url('http://127.0.0.1:4174/')
        page.reload()
        page.locator('.book-head strong').wait_for()
        click('Profile')
        click('Logout')
        login('localowner','new-local')
        click('Admins')
        click('＋ Create Admin')
        page.get_by_placeholder('lowercase, 3-20 chars').fill('localstaff')
        page.get_by_placeholder('auto-generate').fill('local-temp')
        click('Create Account')
        page.locator('.tp').first.wait_for()
        page.locator('.x-btn').click()
        click('Logout')
        page.wait_for_url('**/login')
        private=[]
        page.on('request',lambda r: private.append(r.url) if '/api/admin/settings' in r.url else None)
        login('localstaff','local-temp')
        setup()
        page.wait_for_url('**/panel')
        page.get_by_text('House P/L',exact=True).wait_for()
        assert page.locator('.panel-nav button').count()==8
        assert page.get_by_role('button',name='Settings',exact=True).count()==0
        for tab in ['Users & Coins','Matches','Deposits','Withdrawals','Referrals','Admins','Audit Log']:
            click(tab)
            page.wait_for_timeout(400)
            layout('admin '+tab)
            if tab=='Users & Coins':
                for action in ['＋ Create User','+ Coins','− Coins','Reset password']:
                    page.get_by_role('button',name=action,exact=True).first.wait_for()
            if tab=='Admins':
                page.get_by_role('button',name='＋ Create Admin').wait_for()
                page.get_by_text('Your account',exact=True).wait_for()
        assert not private,private
        assert not errors,errors
        print('Browser owner, mobile player and admin permissions passed')
    except Exception:
        print(page.url,page.locator('body').inner_text()[:500],errors)
        raise
    finally:
        browser.close()
