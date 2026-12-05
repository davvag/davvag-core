<?php
/** Schema-declared secondary indexes. Identifiers/columns are validated before DDL. */
final class SOSSMySQLSchemaIndexes {
    public static function definitions($schema) {
        $fields=[]; foreach($schema->fields as $field)$fields[$field->fieldName]=true;
        $result=[];
        foreach(($schema->indexes??[]) as $index) {
            if(!is_object($index)||!preg_match('/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/D',$index->name??'')||isset($result[$index->name]))throw new InvalidArgumentException('Invalid schema index name.');
            if(!is_array($index->columns??null)||!$index->columns||count($index->columns)>8)throw new InvalidArgumentException('Invalid schema index columns.');
            $columns=[];
            foreach($index->columns as $column) {
                if(!is_string($column)||!preg_match('/^[a-zA-Z][a-zA-Z0-9_]*$/D',$column)||!isset($fields[$column]))throw new InvalidArgumentException('Unknown schema index column.');
                $columns[]=$column;
            }
            $result[$index->name]=['columns'=>$columns,'unique'=>($index->unique??false)===true];
        }
        return $result;
    }
    public static function synchronize($connection,$namespace,$schema) {
        $definitions=self::definitions($schema);if(!$definitions)return;
        $existing=[];$rows=$connection->query('SHOW INDEX FROM `'.$namespace.'`');
        while($row=$rows->fetch_assoc()){$name=$row['Key_name'];$existing[$name]['columns'][(int)$row['Seq_in_index']]=$row['Column_name'];$existing[$name]['unique']=!(bool)$row['Non_unique'];}
        $rows->free();
        foreach($definitions as $name=>$definition) {
            if(isset($existing[$name])) {
                ksort($existing[$name]['columns']);$existing[$name]['columns']=array_values($existing[$name]['columns']);
                if($existing[$name]!==$definition)throw new RuntimeException('Schema index definition differs from installed index: '.$name);
                continue;
            }
            $columns='`'.implode('`,`',$definition['columns']).'`';
            try{$connection->query('ALTER TABLE `'.$namespace.'` ADD '.($definition['unique']?'UNIQUE ':'').'INDEX `'.$name.'` ('.$columns.')');}
            catch(mysqli_sql_exception $e){if($e->getCode()!==1061)throw $e;/* Concurrent first-use DDL; next synchronization validates it. */}
        }
    }
}
