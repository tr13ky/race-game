// Transition grants a type: cards that care about types (Dove, Student Activist) must count the played unit as that type.
const t=(n,setup,run,expect,x={})=>({n,setup,run,expect,...x});
const V=(tag,x={})=>({c:'Voter',tag,...x});
module.exports={
  Dove:[
    t('Transition plays a unit as Progressive: it can use Dove\'s granted Activate',{me:{discard:['Voter']},opp:{deck:['Protestor']},d0:['Transition','Dove']},[['act',0,'Transition'],['grant','Voter','Dove']],{d:{'opp.hand':1},card:{Voter:{fac:'Progressive',act:true}}},{picks:['Voter','Progressive','d0','opp'],subject:'Dove'}),
  ],
  // The type is chosen and given BEFORE the unit enters play, so checks made as it enters see it (Weed, "played here" bonuses).
  Weed:[
    t('Transition plays a unit as Progressive: Weed gives it Entrench 1 at once',{me:{discard:['Voter']},d0:['Transition','Weed']},[['act',0,'Transition']],{card:{Voter:{fac:'Progressive',ent:true,entX:'=1'}}},{picks:['Voter','Progressive','d0'],subject:'Weed'}),
  ],
  'Molotov Cocktail':[
    t('Transition plays a unit as Progressive here: it gains +1 Attack on entry',{me:{discard:['Voter']},d0:['Transition','Molotov Cocktail']},[['act',0,'Transition']],{card:{Voter:{fac:'Progressive',atk:'=2'}}},{picks:['Voter','Progressive','d0'],subject:'Molotov Cocktail'}),
  ],
  'Semi-Auto Assault Rifle':[
    t('Transition plays a unit as Fascist here: it gains +1 Attack on entry',{me:{discard:['Voter']},d0:['Transition','Semi-Auto Assault Rifle']},[['act',0,'Transition']],{card:{Voter:{fac:'Fascist',atk:'=2'}}},{picks:['Voter','Fascist','d0'],subject:'Semi-Auto Assault Rifle'}),
  ],
  'Student Activist':[
    t('Transition plays a unit as Progressive: it can use the granted Activate',{me:{discard:['Voter']},d0:['Transition','Student Activist']},[['act',0,'Transition'],['grant','Voter','Student Activist']],{d:{'me.pop':3},card:{Voter:{fac:'Progressive',act:true}}},{picks:['Voter','Progressive','d0'],subject:'Student Activist'}),
  ]};
