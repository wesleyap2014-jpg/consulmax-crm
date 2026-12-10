import type { Page } from "playwright";

export class AssemblySession<T> {
  private current: T | null = null;
  stats = { logins: 0, reuses: 0, resets: 0 };
  constructor(private readonly create: () => Promise<T>, private readonly dispose: (item:T)=>Promise<unknown>) {}
  async acquire(prepare: (item:T)=>Promise<void>) {
    if (this.current) {
      try {
        await prepare(this.current);
        this.stats.reuses++;
        return { item: this.current, reused: true };
      } catch {
        await this.reset(true);
      }
    }
    const item = await this.create();
    this.current = item;
    this.stats.logins++;
    return { item, reused: false };
  }
  async reset(recovery = false) {
    const item = this.current;
    this.current = null;
    if (item) {
      if (recovery) this.stats.resets++;
      await this.dispose(item).catch(()=>undefined);
    }
  }
}

async function overlayVisible(page: Page) {
  const titles = page.getByText(/^Detalhes(?:\s*[x×])?$/i);
  const heads = page.getByText(/^Tipo\s+Contempla[cç][aã]o$/i);
  for (const loc of [titles,heads]) {
    for (let i=0;i<await loc.count();i++) if (await loc.nth(i).isVisible()) return true;
  }
  return false;
}

export async function assertAssemblySearchPage(page: Page, expectedUrl: string) {
  if (page.isClosed()) throw new Error("Página BB encerrada.");
  const actual = new URL(page.url()), expected = new URL(expectedUrl);
  if (actual.origin !== expected.origin || actual.pathname !== expected.pathname)
    throw new Error("Sessão BB não está na página de resultados.");
  if (await page.locator('input[type="password"]:visible').count()) throw new Error("Sessão BB expirou.");
  const fields = page.locator('input:visible:not([type="image"]):not([type="button"]):not([type="submit"]):not([type="hidden"]):not([type="password"])');
  if (!(await fields.first().isVisible())) throw new Error("Campo de grupo BB indisponível.");
}

export async function prepareAssemblyPage(page: Page, expectedUrl: string) {
  await assertAssemblySearchPage(page,expectedUrl);
  if (!(await overlayVisible(page))) return;
  // Limit the close action to the visible header of the Detalhes overlay.
  const clicked = await page.locator("body").evaluate(body => {
    const visible = (el:Element) => {
      const r=el.getBoundingClientRect(), s=getComputedStyle(el);
      return r.width>0 && r.height>0 && s.visibility!=="hidden" && s.display!=="none";
    };
    const clean=(s:string|null|undefined)=>String(s||"").replace(/\s+/g," ").trim();
    const headers=Array.from(body.querySelectorAll("td,th,span,div")).filter(el=>
      visible(el) && /^Detalhes(?:\s*[x×])?$/i.test(clean((el as HTMLElement).innerText)));
    for(const header of headers) {
      const scopes=[header,header.closest("tr"),header.parentElement].filter(Boolean) as Element[];
      for(const scope of scopes) {
        // Do not search a larger area containing unrelated controls.
        if(!/^Detalhes(?:\s*[x×])?$/i.test(clean((scope as HTMLElement).innerText))) continue;
        const candidates=Array.from(scope.querySelectorAll("a,button,input,img,span,[role=button]"));
        const target=candidates.find(el=>{
          if(!visible(el)) return false;
          const value=clean((el as HTMLElement).innerText || (el as HTMLInputElement).value);
          const attrs=[el.getAttribute("title"),el.getAttribute("alt"),el.getAttribute("aria-label")].map(clean);
          return /^[x×]$/i.test(value) || attrs.some(s=>/^(?:x|×|fechar(?: detalhes)?|close)$/i.test(s)) || /(?:close|fechar)/i.test(el.id);
        });
        if(target) { (target as HTMLElement).click(); return true; }
      }
    }
    return false;
  }).catch(()=>false);
  if(clicked) {
    for(let i=0;i<10;i++) {
      if(!(await overlayVisible(page).catch(()=>true))) {
        await assertAssemblySearchPage(page,expectedUrl);
        return;
      }
      await page.waitForTimeout(200);
    }
  }
  // Reload only the current authorized page; if this cannot restore it, the caller relogs.
  await page.reload({waitUntil:"domcontentloaded",timeout:30000});
  await assertAssemblySearchPage(page,expectedUrl);
  if(await overlayVisible(page)) throw new Error("Painel Detalhes BB não pôde ser fechado.");
}
