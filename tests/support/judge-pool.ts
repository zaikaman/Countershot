import { readPool } from '../../server/personal-agent/enrollment.js';

export function judgePool() {
  const pool = readPool(JSON.stringify({
    expires: Date.UTC(2027,0,16,23),
    slots:['a','b'].map(c=>({
      origin:'https://cs-judge-'+c.repeat(16)+'-test.sprites.app',proxy:'fm2_'+c.repeat(40),key:c.repeat(64),
    })),
  }))!;
  return {...pool, expires: Date.now()+86400000};
}
