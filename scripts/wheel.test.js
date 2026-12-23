const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { runInNewContext } = require('node:vm');

// Exercise the two production controllers with a manual animation clock.
// No drawing surface: these tests cover the controls and shared selection.
function mount(search = '') {
    const elements = new Map();
    const frames = new Map();
    let now = 100, id = 0;
    function element(key) {
        if (!elements.has(key)) elements.set(key, {
            dataset: {}, style: {setProperty() {}}, classList: {toggle() {}},
            querySelector: element,
            querySelectorAll: selector => groups[selector] || [],
            getAttribute(attr) { return this[attr] ?? null; },
            setAttribute(attr, value) { this[attr] = value; },
            getBoundingClientRect() { return {top: 100, width: 400, height: 300}; },
            getContext: () => ({setTransform(){}, clearRect(){}}),
            addEventListener(event, fn) { this['on'+event] = fn; },
            dispatchEvent(event) { this['on'+event.type]?.(event); },
            click() { this.onclick(); },
            setPointerCapture(){}, hasPointerCapture: () => true,
            focus() { this.focused = true; },
            scrollIntoView() { this.scrolled = true; }
        });
        return elements.get(key);
    }
    const list = (name, n) => Array.from({length:n}, (_, i) => element(name+i));
    const groups = {
        '[data-node]': list('age',13), 'button': list('sign',12),
        '[name="wheel-view"]': list('view',5), 'article': list('article',5)
    };
    groups['[name="wheel-view"]'].forEach((radio,i) => {
        radio.parentElement = {querySelector: () => ({textContent: 'View '+i})};
    });
    groups['[data-node]'].forEach((node,i) => Object.assign(node, {
        'data-name': 'Age '+i, 'data-span': 'Dates '+i, 'data-start-year': -23970+2160*i,
        'data-end-year': -21810+2160*i, 'data-href': '/age/'+i
    }));
    class Observer { observe() {} }
    const root = element('[data-chronology]');
    Object.assign(element('.chronology__cinema'), {
        appendChild(player) { this.player = player; },
        showModal() { this.open = true; },
        close() { this.open = false; this.onclose(); },
        after(player) { this.restored = player; }
    });
    const motion = element('motion');
    const env = {
        window: {ResizeObserver:Observer, IntersectionObserver:Observer, matchMedia:()=>motion},
        ResizeObserver: Observer, IntersectionObserver: Observer,
        CustomEvent: class { constructor(type, {detail}) {this.type=type;this.detail=detail;} },
        document: Object.assign(element('document'), {documentElement:{lang:'en'}, createElement:()=>element('surface')}),
        fetch: () => new Promise(()=>{}), location: {search}, URLSearchParams,
        getComputedStyle:()=>({getPropertyValue:()=>''}), performance:{now:()=>now},
        requestAnimationFrame(fn) { frames.set(++id,fn); return id; },
        cancelAnimationFrame(key) { frames.delete(key); }
    };
    for (const script of ['wheel','chronology']) {
        runInNewContext(readFileSync(join(__dirname,'../static/js/'+script+'.js'),'utf8'),env);
    }
    function tick() {
        now += 50;
        const callbacks = [...frames.values()];
        frames.clear();
        callbacks.forEach(fn=>fn(now));
    }
    function view(i) {
        const radio = element('view'+i);
        radio.checked = true;
        radio.onchange();
    }
    return {element, view, tick, root};
}

test('direct navigation preserves the sky clock separately from daily rotation', () => {
    const {element,view} = mount();
    const range = element('[type=range]');
    range.value = '360';
    range.oninput();
    view(1);
    range.value = '8200';
    range.oninput();
    view(3);
    assert.equal(range.value, 8200);
    element('[data-reset]').click();
    view(2);
    assert.equal(range.value, 0);
    view(0);
    assert.equal(range.value, 360);
});

test('a tap toggles playback, a vertical gesture does not start it', () => {
    const {element,tick} = mount();
    const canvas = element('canvas');
    const e = {clientX:10, clientY:10, pointerId:1, isPrimary:true, button:0};
    canvas.onpointerdown(e);
    canvas.onpointermove({...e,clientY:60});
    canvas.onpointerup(e);
    assert.equal(element('[data-run]').textContent,'Play');
    canvas.onpointerdown(e);
    canvas.onpointerup(e);
    tick();
    assert.equal(element('[data-run]').textContent,'Pause');
    canvas.onpointerdown(e);
    canvas.onpointerup(e);
    assert.equal(element('[data-run]').textContent,'Play');
});

test('the native age picker, wheel, desktop stops and chapter links agree', () => {
    const {element,view} = mount();
    view(4);
    const picker = element('[data-age-picker]');
    picker.value = '6';
    picker.onchange();
    assert.equal(element('[data-chapter]').href, '/age/6');
    element('sign8').click();
    assert.equal(picker.value,'9');
    assert.equal(element('age9')['aria-pressed'],'true');
    element('age2').click();
    assert.equal(picker.value,'2');
    assert.equal(element('[data-chapter]').href,'/age/2');
    assert.equal(element('[data-readout-cta]').href,'/age/2');
});

test('pausing the chronology preserves its position on resume', () => {
    const {element,tick} = mount();
    const play = element('[data-play]');
    play.click();
    for(let i=0;i<200;i++) tick();
    const picker = element('[data-age-picker]');
    const before = picker.value;
    assert.ok(Number(before)>0);
    play.click();
    for(let i=0;i<100;i++) tick();
    play.click();
    tick();
    assert.equal(picker.value,before);
});

test('chapter links open the requested age with its timeline dates', () => {
    const {element,view} = mount('?age=6');
    assert.equal(element('#observatory').scrolled,true);
    assert.equal(element('#observatory').hidden,false);
    assert.equal(element('#age-list').hidden,true);
    assert.equal(element('[data-hud-span]').textContent,'Dates 6');
    view(4);
    assert.equal(element('[data-chapter]').href,'/age/6');
    assert.equal(element('[data-explore]').hidden,true);
    assert.equal(mount('?age=99').element('#observatory').scrolled,undefined);
});

test('closing the full-screen sky restores its player, age and focus', () => {
    const {element} = mount();
    const expand = element('[data-expand]');
    const cinema = element('.chronology__cinema');
    const player = element('.chronology__player');
    const picker = element('[data-age-picker]');
    expand.click();
    assert.equal(cinema.player,player);
    assert.equal(cinema.open,true);
    assert.equal(expand['aria-expanded'],'true');
    expand.focused = false;
    picker.value = '5';
    picker.onchange();
    cinema.close();
    assert.equal(cinema.restored,player);
    assert.equal(expand.focused,true);
    assert.equal(expand['aria-expanded'],'false');
    assert.equal(element('[data-readout-cta]').href,'/age/5');
    expand.click();
    expand.click();
    assert.equal(cinema.open,false);
    assert.equal(picker.value,'5');
});
